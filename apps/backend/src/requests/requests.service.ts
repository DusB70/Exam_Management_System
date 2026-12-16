import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { MedicalSubmission, Prisma } from '@prisma/client';

interface MedicalSubject {
  timetable_id: number;
  exam_name: string;
  course_id: number;
  course_code: string;
  title: string;
  semester: string;
  date: string;
  attempt_number: number;
}

type MedicalOption = MedicalSubject & {
  status: 'AVAILABLE' | 'SUBMITTED' | 'EXPIRED' | 'UPCOMING';
  deadline: { date: string; days_remaining: number } | null;
};

const medicalDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Colombo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

@Injectable()
export class RequestsService {
  private readonly uploadsDir = path.join(process.cwd(), 'uploads');

  constructor(private readonly prisma: PrismaService) {
    // Ensure uploads directory exists
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
  }

  // Helper to resolve student profile from user_id
  async getStudentByUserId(userId: number) {
    const student = await this.prisma.student.findUnique({
      where: { user_id: userId },
      include: { user: true },
    });
    if (!student) {
      throw new ForbiddenException('User is not registered as a student.');
    }
    return student;
  }

  // Save an uploaded file buffer to local disk and return unique filename
  async saveFile(file: Express.Multer.File): Promise<string> {
    if (!file) {
      throw new BadRequestException('File upload is missing.');
    }
    const fileExt = path.extname(file.originalname);
    const randomName = crypto.randomBytes(16).toString('hex');
    const filename = `${randomName}${fileExt}`;
    const filePath = path.join(this.uploadsDir, filename);

    await fs.promises.writeFile(filePath, file.buffer);
    return filename;
  }

  // Retrieve local file path securely
  getFilePath(filename: string): string {
    const filePath = path.join(this.uploadsDir, filename);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Requested file not found on disk.');
    }
    return filePath;
  }

  // ==========================================
  // MEDICAL SUBMISSIONS
  // ==========================================

  async getMedicalOptions(userId: number): Promise<MedicalOption[]> {
    const student = await this.getStudentByUserId(userId);
    return this.findMedicalOptions(student.student_id, student.batch);
  }

  private async findMedicalOptions(
    studentId: number,
    batch: string | null,
    timetableIds?: number[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<MedicalOption[]> {
    if (!batch) return [];

    const today = new Date(`${medicalDateFormat.format(new Date())}T00:00:00.000Z`);
    const timetables = await db.examTimetable.findMany({
      where: {
        timetable_id: timetableIds ? { in: timetableIds } : undefined,
        batch,
        is_published: true,
        exam_name: { not: null },
        course: { registrations: { some: { student_id: studentId } } },
      },
      include: {
        course: {
          select: {
            course_code: true,
            course_name: true,
            semester: true,
            registrations: {
              where: { student_id: studentId },
              orderBy: { attempt_number: 'desc' },
              select: { attempt_number: true, registration_date: true },
            },
          },
        },
      },
      orderBy: [{ exam_date: 'desc' }, { start_time: 'asc' }, { timetable_id: 'asc' }],
    });

    const submissions = await db.medicalSubmission.findMany({
      where: { student_id: studentId },
      select: { subjects: true },
    });
    const submittedCourseIds = new Set<number>();
    const submittedCourseCodes = new Set<string>();
    for (const { subjects } of submissions) {
      if (!Array.isArray(subjects)) continue;
      for (const subject of subjects) {
        if (!subject || typeof subject !== 'object' || Array.isArray(subject)) continue;
        if (typeof subject.course_id === 'number') {
          submittedCourseIds.add(subject.course_id);
        } else {
          const code = subject.course_code ?? subject.code;
          if (typeof code === 'string') submittedCourseCodes.add(code.trim().toUpperCase());
        }
      }
    }

    return timetables.flatMap((exam) => {
      const date = exam.exam_date.toISOString().slice(0, 10);
      const attempt = exam.course.registrations.find(
        (registration) =>
          !registration.registration_date ||
          medicalDateFormat.format(registration.registration_date) <= date,
      );
      if (!attempt || !exam.exam_name?.trim()) return [];
      const submitted =
        submittedCourseIds.has(exam.course_id) ||
        submittedCourseCodes.has(exam.course.course_code.trim().toUpperCase());
      const deadlineDate = new Date(exam.exam_date);
      deadlineDate.setUTCDate(deadlineDate.getUTCDate() + 14);
      let status: MedicalOption['status'] = 'AVAILABLE';
      if (submitted) status = 'SUBMITTED';
      else if (deadlineDate < today) status = 'EXPIRED';
      else if (exam.exam_date > today) status = 'UPCOMING';
      return [
        {
          timetable_id: exam.timetable_id,
          exam_name: exam.exam_name,
          course_id: exam.course_id,
          course_code: exam.course.course_code,
          title: exam.course.course_name,
          semester: exam.course.semester,
          date,
          attempt_number: attempt.attempt_number,
          status,
          deadline:
            status === 'AVAILABLE'
              ? {
                  date: deadlineDate.toISOString().slice(0, 10),
                  days_remaining: Math.round(
                    (deadlineDate.getTime() - today.getTime()) / 86_400_000,
                  ),
                }
              : null,
        },
      ];
    });
  }

  async createMedicalSubmission(
    userId: number,
    timetableIds: unknown,
    medicalCertFile: Express.Multer.File,
    requestLetterFile?: Express.Multer.File,
  ) {
    if (
      !Array.isArray(timetableIds) ||
      timetableIds.length === 0 ||
      timetableIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
    ) {
      throw new BadRequestException('Select at least one missed subject from your timetable.');
    }
    const ids = [...new Set<number>(timetableIds)];
    const student = await this.getStudentByUserId(userId);
    this.validateMedicalSelection(
      await this.findMedicalOptions(student.student_id, student.batch, ids),
      ids.length,
    );

    let certificate: string | undefined;
    let letter: string | undefined;
    try {
      certificate = await this.saveFile(medicalCertFile);
      letter = requestLetterFile ? await this.saveFile(requestLetterFile) : undefined;
      return await this.prisma.$transaction(
        async (tx) => {
          const current = await this.findMedicalOptions(student.student_id, student.batch, ids, tx);
          this.validateMedicalSelection(current, ids.length);

          const groups = new Map<string, MedicalSubject[]>();
          for (const {
            timetable_id,
            exam_name,
            course_id,
            course_code,
            title,
            semester,
            date,
            attempt_number,
          } of current) {
            const key = JSON.stringify([semester, exam_name]);
            const group = groups.get(key) ?? [];
            group.push({
              timetable_id,
              exam_name,
              course_id,
              course_code,
              title,
              semester,
              date,
              attempt_number,
            });
            groups.set(key, group);
          }

          return Promise.all(
            Array.from(groups.values(), (group) =>
              tx.medicalSubmission.create({
                data: {
                  student_id: student.student_id,
                  exam_name: group[0].exam_name,
                  subjects: group.map((subject) => ({ ...subject })),
                  medical_certificate_url: certificate,
                  request_letter_url: letter,
                },
              }),
            ),
          );
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      await Promise.all([this.removeUploadedFile(certificate), this.removeUploadedFile(letter)]);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException(
          'Medical submissions changed while you were applying. Review the subject list and try again.',
        );
      }
      throw error;
    }
  }

  private validateMedicalSelection(subjects: MedicalOption[], expectedCount: number) {
    if (subjects.length !== expectedCount) {
      throw new BadRequestException('Select subjects from your published timetable.');
    }
    const submitted = subjects.find((subject) => subject.status === 'SUBMITTED');
    if (submitted) {
      throw new ConflictException(
        `A medical has already been submitted for ${submitted.course_code}.`,
      );
    }
    const unavailable = subjects.find((subject) => subject.status !== 'AVAILABLE');
    if (unavailable) {
      const reason =
        unavailable.status === 'UPCOMING'
          ? 'The exam has not taken place yet'
          : 'The 14-day deadline has passed';
      throw new BadRequestException(`${reason} for ${unavailable.course_code}.`);
    }
    if (new Set(subjects.map((subject) => subject.course_id)).size !== subjects.length) {
      throw new BadRequestException('Select each subject only once.');
    }
  }

  private async describeMedicalSemesters<T extends MedicalSubmission>(medicals: T[]) {
    const subjectsOf = (medical: T) =>
      Array.isArray(medical.subjects)
        ? (medical.subjects.filter(
            (subject) => subject && typeof subject === 'object' && !Array.isArray(subject),
          ) as Partial<MedicalSubject>[])
        : [];
    const legacyCodes = [
      ...new Set(
        medicals.flatMap((medical) =>
          subjectsOf(medical)
            .filter((subject) => !subject.semester && subject.course_code)
            .map((subject) => subject.course_code.toUpperCase()),
        ),
      ),
    ];
    const courses = legacyCodes.length
      ? await this.prisma.course.findMany({
          where: { course_code: { in: legacyCodes, mode: 'insensitive' } },
          select: { course_code: true, semester: true },
        })
      : [];
    const semesterByCode = new Map(
      courses.map((course) => [course.course_code.toUpperCase(), course.semester]),
    );
    return medicals.map((medical) => ({
      ...medical,
      semesters: [
        ...new Set(
          subjectsOf(medical)
            .map(
              (subject) =>
                subject.semester || semesterByCode.get(subject.course_code?.toUpperCase()),
            )
            .filter(Boolean),
        ),
      ].sort(),
    }));
  }

  // ==========================================
  // GRACE CHANCE APPLICATIONS
  // ==========================================

  async createGraceChanceApplication(userId: number, dto: any) {
    const student = await this.getStudentByUserId(userId);

    return this.prisma.graceChanceApplication.create({
      data: {
        student_id: student.student_id,
        date_of_registration: new Date(dto.date_of_registration),
        address: dto.address,
        phone: dto.phone,
        faculty: dto.faculty || 'Technology',
        total_credits: parseFloat(dto.total_credits) || 0,
        internship_credits: parseFloat(dto.internship_credits) || 0,
        research_credits: parseFloat(dto.research_credits) || 0,
        industrial_credits: parseFloat(dto.industrial_credits) || 0,
        course_credits: parseFloat(dto.course_credits) || 0,
        incomplete_subjects: dto.incomplete_subjects || [],
        total_incomplete_credits: parseFloat(dto.total_incomplete_credits) || 0,
        credit_percentage: parseFloat(dto.credit_percentage) || 0,
        status: 'PENDING',
        declaration_signed: dto.declaration_signed === true,
      },
    });
  }

  // ==========================================
  // RECORRECTION REQUESTS
  // ==========================================

  async createRecorrectionRequest(
    userId: number,
    examName: string,
    academicYear: number,
    semester: string,
    subjects: any[],
    totalAmountPaid: number,
    receiptFile: Express.Multer.File,
  ) {
    const student = await this.getStudentByUserId(userId);

    if (!examName) throw new BadRequestException('Exam name is required.');
    if (!academicYear) throw new BadRequestException('Academic year is required.');
    if (!semester) throw new BadRequestException('Semester is required.');
    if (!subjects || subjects.length === 0)
      throw new BadRequestException('Subjects list is required.');
    if (!receiptFile) throw new BadRequestException('Payment receipt file is required.');

    const receiptUrl = await this.saveFile(receiptFile);

    return this.prisma.recorrectionRequest.create({
      data: {
        student_id: student.student_id,
        exam_name: examName,
        academic_year: Number(academicYear),
        semester: semester,
        subjects: subjects,
        total_amount_paid: Number(totalAmountPaid) || 0,
        receipt_url: receiptUrl,
        status: 'PENDING',
      },
    });
  }

  // ==========================================
  // QUERY & MANAGEMENT ENDPOINTS
  // ==========================================

  // Fetch all requests submitted by a specific student user
  async getStudentRequests(userId: number) {
    const student = await this.getStudentByUserId(userId);
    const studentId = student.student_id;

    const [medicals, graces, recorrections] = await Promise.all([
      this.prisma.medicalSubmission.findMany({
        where: { student_id: studentId },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.graceChanceApplication.findMany({
        where: { student_id: studentId },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.recorrectionRequest.findMany({
        where: { student_id: studentId },
        orderBy: { created_at: 'desc' },
      }),
    ]);

    return { medicals: await this.describeMedicalSemesters(medicals), graces, recorrections };
  }

  // Staff endpoint: Fetch all requests from all students
  async getAllSubmissions() {
    const includeStudent = {
      include: {
        student: {
          include: {
            user: {
              select: {
                full_name: true,
                email: true,
              },
            },
          },
        },
      },
    };

    const [medicals, graces, recorrections] = await Promise.all([
      this.prisma.medicalSubmission.findMany({
        ...includeStudent,
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.graceChanceApplication.findMany({
        ...includeStudent,
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.recorrectionRequest.findMany({
        ...includeStudent,
        orderBy: { created_at: 'desc' },
      }),
    ]);

    return { medicals: await this.describeMedicalSemesters(medicals), graces, recorrections };
  }

  // Update submission status (Approve/Reject)
  async updateStatus(type: 'medical' | 'grace' | 'recorrection', id: number, status: string) {
    const validStatuses = ['PENDING', 'APPROVED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      throw new BadRequestException(
        'Invalid status value. Must be PENDING, APPROVED, or REJECTED.',
      );
    }

    if (type === 'medical') {
      const record = await this.prisma.medicalSubmission.findUnique({ where: { medical_id: id } });
      if (!record) throw new NotFoundException('Medical submission not found.');
      return this.prisma.medicalSubmission.update({
        where: { medical_id: id },
        data: { status },
      });
    } else if (type === 'grace') {
      const record = await this.prisma.graceChanceApplication.findUnique({
        where: { grace_id: id },
      });
      if (!record) throw new NotFoundException('Grace chance application not found.');
      return this.prisma.graceChanceApplication.update({
        where: { grace_id: id },
        data: { status },
      });
    } else if (type === 'recorrection') {
      const record = await this.prisma.recorrectionRequest.findUnique({
        where: { recorrection_id: id },
      });
      if (!record) throw new NotFoundException('Recorrection request not found.');
      return this.prisma.recorrectionRequest.update({
        where: { recorrection_id: id },
        data: { status },
      });
    } else {
      throw new BadRequestException('Invalid request type.');
    }
  }

  // Fetch full details of a specific request including student info
  async getRequestDetails(type: 'medical' | 'grace' | 'recorrection', id: number) {
    const includeStudent = {
      include: {
        student: {
          include: {
            user: true,
          },
        },
      },
    };

    if (type === 'medical') {
      const record = await this.prisma.medicalSubmission.findUnique({
        where: { medical_id: id },
        ...includeStudent,
      });
      if (!record) throw new NotFoundException('Medical record not found.');
      return record;
    } else if (type === 'grace') {
      const record = await this.prisma.graceChanceApplication.findUnique({
        where: { grace_id: id },
        ...includeStudent,
      });
      if (!record) throw new NotFoundException('Grace chance record not found.');
      return record;
    } else if (type === 'recorrection') {
      const record = await this.prisma.recorrectionRequest.findUnique({
        where: { recorrection_id: id },
        ...includeStudent,
      });
      if (!record) throw new NotFoundException('Recorrection record not found.');
      return record;
    } else {
      throw new BadRequestException('Invalid request type.');
    }
  }

  private async removeUploadedFile(filename?: string | null) {
    if (!filename) return;
    const filePath = path.join(this.uploadsDir, filename);
    await fs.promises.unlink(filePath).catch(() => {});
  }

  async deleteSubmission(
    type: 'medical' | 'grace' | 'recorrection',
    id: number,
    executorUserId: number,
    executorRole: string,
  ) {
    const isStudent = executorRole === 'STUDENT';

    if (type === 'medical') {
      const record = await this.prisma.medicalSubmission.findUnique({
        where: { medical_id: id },
        include: { student: true },
      });
      if (!record) throw new NotFoundException('Medical submission not found.');
      if (isStudent) {
        if (record.student.user_id !== executorUserId) {
          throw new ForbiddenException('You can only delete your own submissions.');
        }
        if (record.status !== 'PENDING') {
          throw new BadRequestException('Only pending submissions can be deleted.');
        }
      }
      await this.prisma.medicalSubmission.delete({ where: { medical_id: id } });
      for (const filename of [record.medical_certificate_url, record.request_letter_url]) {
        if (!filename) continue;
        const remaining = await this.prisma.medicalSubmission.findFirst({
          where: { OR: [{ medical_certificate_url: filename }, { request_letter_url: filename }] },
          select: { medical_id: true },
        });
        if (!remaining) await this.removeUploadedFile(filename);
      }
      return { medical_id: id };
    }

    if (type === 'grace') {
      const record = await this.prisma.graceChanceApplication.findUnique({
        where: { grace_id: id },
        include: { student: true },
      });
      if (!record) throw new NotFoundException('Grace chance application not found.');
      if (isStudent) {
        if (record.student.user_id !== executorUserId) {
          throw new ForbiddenException('You can only delete your own applications.');
        }
        if (record.status !== 'PENDING') {
          throw new BadRequestException('Only pending applications can be deleted.');
        }
      }
      await this.prisma.graceChanceApplication.delete({ where: { grace_id: id } });
      return { grace_id: id };
    }

    if (type === 'recorrection') {
      const record = await this.prisma.recorrectionRequest.findUnique({
        where: { recorrection_id: id },
        include: { student: true },
      });
      if (!record) throw new NotFoundException('Recorrection request not found.');
      if (isStudent) {
        if (record.student.user_id !== executorUserId) {
          throw new ForbiddenException('You can only delete your own requests.');
        }
        if (record.status !== 'PENDING') {
          throw new BadRequestException('Only pending requests can be deleted.');
        }
      }
      await this.prisma.recorrectionRequest.delete({ where: { recorrection_id: id } });
      await this.removeUploadedFile(record.receipt_url);
      return { recorrection_id: id };
    }

    throw new BadRequestException('Invalid request type.');
  }
}
