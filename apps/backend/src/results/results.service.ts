import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { StudentCourseGrade, StudentSemesterGpa } from '@prisma/client';
import PDFDocument from 'pdfkit';
import * as XLSX from 'xlsx';
import { NotificationsService } from '../notifications/notifications.service';
import { readCourseMarksConfig, resolveCaAllocation } from '../marks/course-ca-allocation';

function formatPublishedAttempt(attempt: StudentCourseGrade | null) {
  if (!attempt?.is_published) return null;

  return {
    grade: attempt.grade,
    grade_point: attempt.grade_point,
    marks: attempt.total_marks,
    is_published: attempt.is_published,
  };
}

@Injectable()
export class ResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private async getStudentByUserId(userId: number) {
    const student = await this.prisma.student.findUnique({
      where: { user_id: userId },
      include: {
        degree: {
          include: {
            department: true,
          },
        },
      },
    });
    if (!student) {
      throw new NotFoundException(`Student profile not found for user ID ${userId}`);
    }
    return student;
  }

  // Publish results for all students in a semester
  async publishResults(academicYear: number, semester: string, executorUserId: number) {
    const students = await this.prisma.student.findMany({
      where: {
        registrations: {
          some: {
            course: {
              semester,
            },
          },
        },
      },
    });

    if (students.length === 0) {
      throw new BadRequestException(
        `No students found for Academic Year ${academicYear} Semester ${semester}`,
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const gpas: StudentSemesterGpa[] = [];

      for (const student of students) {
        // Calculate SGPAs & CGPAs
        const calculation = await this.calculateGpaInternal(
          tx,
          student.student_id,
          academicYear,
          semester,
        );

        if (!calculation) continue; // If they have no graded courses, skip

        // Upsert Semester GPA
        const gpaRecord = await tx.studentSemesterGpa.upsert({
          where: {
            student_id_academic_year_semester: {
              student_id: student.student_id,
              academic_year: academicYear,
              semester,
            },
          },
          update: {
            semester_gpa: calculation.sgpa,
            cumulative_gpa: calculation.cgpa,
            total_credits: calculation.semesterCredits,
            is_published: true,
            is_locked: true,
          },
          create: {
            student_id: student.student_id,
            academic_year: academicYear,
            semester,
            semester_gpa: calculation.sgpa,
            cumulative_gpa: calculation.cgpa,
            total_credits: calculation.semesterCredits,
            is_published: true,
            is_locked: true,
          },
        });

        // Publish and Lock all student course grades for this semester
        await tx.studentCourseGrade.updateMany({
          where: {
            student_id: student.student_id,
            course: {
              semester,
            },
          },
          data: {
            is_published: true,
            is_locked: true,
          },
        });

        gpas.push(gpaRecord);
      }

      await this.auditService.logAction(
        executorUserId,
        'RESULTS_PUBLISH',
        'student_semester_gpas',
        `${academicYear}_${semester}`,
        null,
        { year: academicYear, semester, processedCount: gpas.length },
      );

      return {
        success: true,
        count: gpas.length,
      };
    });

    // Send notifications to students synchronously/in-process
    this.notificationsService.sendResultsPublishedNotifications(academicYear, semester);

    return result;
  }

  // Retrieve published grades and GPAs for student portal
  async getStudentReportCard(studentUserId: number) {
    const student = await this.getStudentByUserId(studentUserId);

    // Fetch published GPAs
    const gpas = await this.prisma.studentSemesterGpa.findMany({
      where: {
        student_id: student.student_id,
        is_published: true,
      },
      orderBy: { semester: 'asc' },
    });

    // Fetch all course registrations for the student
    const registrations = await this.prisma.courseRegistration.findMany({
      where: {
        student_id: student.student_id,
      },
      include: {
        course: {
          include: {
            exams: { select: { exam_id: true, exam_type: true } },
            degrees: {
              where: {
                degree_id: student.degree_id,
              },
            },
          },
        },
      },
    });

    // Fetch all grade records for this student
    const studentGrades = await this.prisma.studentCourseGrade.findMany({
      where: {
        student_id: student.student_id,
      },
      include: {
        course: {
          include: {
            exams: { select: { exam_id: true, exam_type: true } },
            degrees: {
              where: {
                degree_id: student.degree_id,
              },
            },
          },
        },
      },
    });

    // Combine courses from registrations and grade records
    const coursesMap = new Map<number, (typeof registrations)[number]['course']>();
    registrations.forEach((r) => {
      if (r.course) {
        coursesMap.set(r.course_id, r.course);
      }
    });
    studentGrades.forEach((g) => {
      if (g.course) {
        coursesMap.set(g.course_id, g.course);
      }
    });

    // Map each combined course to a result grade object
    const grades = Array.from(coursesMap.values()).map((course) => {
      const sgList = studentGrades.filter((sg) => sg.course_id === course.course_id);
      sgList.sort((a, b) => a.attempt_number - b.attempt_number);

      const latestGrade = sgList[sgList.length - 1] || null;
      const properGrade =
        sgList.find((sg) => sg.attempt_number === 1 || sg.attempt_type === 'PROPER') || null;
      const repeat1Grade =
        sgList.find(
          (sg) =>
            sg.attempt_number === 2 ||
            sg.attempt_type === 'REPEAT_1' ||
            sg.attempt_type === 'REPEAT_VIOLATION',
        ) || null;
      const repeat2Grade =
        sgList.find((sg) => sg.attempt_number === 3 || sg.attempt_type === 'REPEAT_2') || null;

      const hasMultipleAttempts = sgList.length > 1;
      const attemptHistory = new Map(
        registrations
          .filter((registration) => registration.course_id === course.course_id)
          .map((registration) => [
            registration.attempt_number,
            {
              attempt_number: registration.attempt_number,
              attempt_type: registration.attempt_type,
              result: null as ReturnType<typeof formatPublishedAttempt>,
            },
          ]),
      );
      for (const grade of sgList) {
        attemptHistory.set(grade.attempt_number, {
          attempt_number: grade.attempt_number,
          attempt_type: grade.attempt_type,
          result: formatPublishedAttempt(grade),
        });
      }

      const courseDegree = course.degrees?.[0];
      const type = courseDegree ? courseDegree.status : 'COMPULSORY';

      const isPublished = latestGrade ? latestGrade.is_published : false;
      const resultStatus = latestGrade ? latestGrade.result_status : null;

      const config = readCourseMarksConfig(course.marks_config);
      const configuredCaWeight = resolveCaAllocation(config, course.exams).total;
      const maxCaWeight = isPublished
        ? configuredCaWeight
        : (config.publishedCaWeight ?? configuredCaWeight);
      const legacyCaPercent = Number(config.caMarks?.[student.student_id]);
      const legacyCaScore = Number.isFinite(legacyCaPercent)
        ? Math.round(((legacyCaPercent * maxCaWeight) / 100) * 10) / 10
        : 0;
      const caObtained =
        config.publishedCaWeight === undefined
          ? latestGrade?.continuous_assessment_marks || legacyCaScore
          : (latestGrade?.continuous_assessment_marks ?? 0);
      const visibleCaObtained =
        maxCaWeight > 0 && (course.ca_published || isPublished) ? caObtained : 0;

      return {
        grade_id: latestGrade?.grade_id || `reg-${course.course_id}`,
        student_id: student.student_id,
        course_id: course.course_id,
        continuous_assessment_marks: visibleCaObtained,
        max_ca_weight: maxCaWeight,
        formatted_ca: `${Number(visibleCaObtained.toFixed(1))} out of ${maxCaWeight}`,
        total_marks: isPublished && latestGrade ? latestGrade.total_marks : 0,
        grade: isPublished && latestGrade ? latestGrade.grade : 'Pending',
        grade_point: isPublished && latestGrade ? latestGrade.grade_point : 0,
        is_published: isPublished,
        result_status: resultStatus,
        is_violated: latestGrade ? latestGrade.is_violated : false,
        is_held: latestGrade ? latestGrade.is_held : false,
        type,
        hasMultipleAttempts,
        attempt_history: [...attemptHistory.values()].sort(
          (a, b) => a.attempt_number - b.attempt_number,
        ),
        attempts: {
          proper: formatPublishedAttempt(properGrade),
          repeat_1: formatPublishedAttempt(repeat1Grade),
          repeat_2: formatPublishedAttempt(repeat2Grade),
        },
        course: {
          course_id: course.course_id,
          course_code: course.course_code,
          course_name: course.course_name,
          credit_value: parseFloat(course.credit_value.toString()),
          semester: course.semester,
          ca_published: course.ca_published,
        },
      };
    });

    // Sort grades by semester
    grades.sort((a, b) => a.course.semester.localeCompare(b.course.semester));

    const violations = await this.prisma.examViolation.findMany({
      where: { student_id: student.student_id },
      orderBy: { created_at: 'desc' },
    });

    return {
      student,
      gpas,
      grades,
      violations,
    };
  }

  // GPA calculation helper
  private async calculateGpaInternal(
    tx: any,
    studentId: number,
    academicYear: number,
    semester: string,
  ) {
    // 1. Fetch current semester grades
    const currentSemesterGrades = await tx.studentCourseGrade.findMany({
      where: {
        student_id: studentId,
        course: {
          semester,
        },
      },
      include: { course: true },
    });

    if (currentSemesterGrades.length === 0) {
      return null;
    }

    let semesterGpProduct = 0;
    let semesterCredits = 0;

    for (const g of currentSemesterGrades) {
      if (g.is_violated || g.is_held || g.result_status === 'VIOLATED') continue;
      if (g.course.is_gpa === false) continue;
      const cred = parseFloat(g.course.credit_value.toString());
      semesterGpProduct += g.grade_point * cred;
      semesterCredits += cred;
    }

    const sgpa = semesterCredits > 0 ? semesterGpProduct / semesterCredits : 0;

    // 2. Fetch all historical grades up to this year/semester to calculate CGPA
    const allHistoricalGrades = await tx.studentCourseGrade.findMany({
      where: {
        student_id: studentId,
        course: {
          semester: { lte: semester },
        },
      },
      include: { course: true },
    });

    let cumulativeGpProduct = 0;
    let cumulativeCredits = 0;

    for (const g of allHistoricalGrades) {
      if (g.is_violated || g.is_held || g.result_status === 'VIOLATED') continue;
      if (g.course.is_gpa === false) continue;
      const cred = parseFloat(g.course.credit_value.toString());
      cumulativeGpProduct += g.grade_point * cred;
      cumulativeCredits += cred;
    }

    const cgpa = cumulativeCredits > 0 ? cumulativeGpProduct / cumulativeCredits : 0;

    return {
      sgpa,
      cgpa,
      semesterCredits,
    };
  }

  async generateReportCardPdfBuffer(studentUserId: number): Promise<Buffer> {
    const report = await this.getStudentReportCard(studentUserId);
    const { student, gpas, grades } = report;

    const deptName = (student as any).degree?.department?.department_name || 'Unknown Department';
    const latestGpa = gpas[gpas.length - 1];
    const displaySemester = latestGpa ? latestGpa.semester : '1';

    // Fetch user details
    const user = await this.prisma.user.findUnique({
      where: { user_id: student.user_id },
    });
    const fullName = user ? user.full_name : 'Unknown Student';

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      // Colors
      const primaryColor = '#1e293b'; // dark slate
      const accentColor = '#0f766e'; // teal
      const textColor = '#334155';
      const lightBg = '#f8fafc';
      const borderColor = '#e2e8f0';

      // Header
      doc
        .fillColor(primaryColor)
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('METROPOLITAN UNIVERSITY OF TECHNOLOGY', { align: 'center' });

      doc
        .fontSize(10)
        .fillColor(textColor)
        .text('Office of the Registrar (Examinations Division)', { align: 'center' })
        .moveDown(1.5);

      // Title
      doc
        .fillColor(accentColor)
        .fontSize(13)
        .font('Helvetica-Bold')
        .text('OFFICIAL ACADEMIC TRANSCRIPT / RESULTS SHEET', { align: 'center' })
        .moveDown(1.5);

      // Student Info Block - 2 Columns
      const startY = doc.y;
      doc
        .fillColor(primaryColor)
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('Student Name:', 50, startY)
        .font('Helvetica')
        .text(fullName, 150, startY)
        .font('Helvetica-Bold')
        .text('Registration No:', 50, startY + 18)
        .font('Helvetica')
        .text(student.registration_number, 150, startY + 18)
        .font('Helvetica-Bold')
        .text('Department:', 50, startY + 36)
        .font('Helvetica')
        .text(deptName, 150, startY + 36);

      doc
        .font('Helvetica-Bold')
        .text('Enrollment Year:', 350, startY)
        .font('Helvetica')
        .text(`${student.batch || '21/22'}`, 450, startY)
        .font('Helvetica-Bold')
        .text('Current Semester:', 350, startY + 18)
        .font('Helvetica')
        .text(`${displaySemester}`, 450, startY + 18)
        .font('Helvetica-Bold')
        .text('Date Generated:', 350, startY + 36)
        .font('Helvetica')
        .text(new Date().toLocaleDateString(), 450, startY + 36)
        .moveDown(3);

      // Divider Line
      doc
        .strokeColor(borderColor)
        .lineWidth(1)
        .moveTo(50, doc.y + 45)
        .lineTo(545, doc.y + 45)
        .stroke()
        .moveDown(3);

      // Grades Table Title
      doc
        .fillColor(primaryColor)
        .fontSize(11)
        .font('Helvetica-Bold')
        .text('Completed Course Unit Grades', 50, doc.y)
        .moveDown(0.5);

      // Table Header
      const tableHeaderY = doc.y;
      doc.rect(50, tableHeaderY, 495, 20).fill(lightBg);
      doc.fillColor(primaryColor).font('Helvetica-Bold').fontSize(8.5);
      doc.text('CODE', 60, tableHeaderY + 6);
      doc.text('COURSE TITLE', 130, tableHeaderY + 6);
      doc.text('CREDITS', 340, tableHeaderY + 6, { width: 50, align: 'center' });
      doc.text('MARKS', 400, tableHeaderY + 6, { width: 50, align: 'center' });
      doc.text('GRADE', 460, tableHeaderY + 6, { width: 40, align: 'center' });
      doc.text('GP', 510, tableHeaderY + 6, { width: 30, align: 'center' });

      let currentY = tableHeaderY + 20;

      // Table Rows
      doc.font('Helvetica').fontSize(8.5).fillColor(textColor);
      for (const g of grades) {
        if (currentY > 700) {
          doc.addPage();
          currentY = 50;
        }

        // Draw thin border bottom
        doc
          .strokeColor(borderColor)
          .lineWidth(0.5)
          .moveTo(50, currentY)
          .lineTo(545, currentY)
          .stroke();

        const isPublished = g.is_published;
        const totalMarksFormatted = isPublished ? g.total_marks.toFixed(1) : 'N/A';
        const gradeText = isPublished
          ? g.result_status === 'PROVISIONAL'
            ? `${g.grade} (P)`
            : g.grade
          : 'Pending';
        const gradePointFormatted = isPublished ? g.grade_point.toFixed(2) : 'N/A';
        const creditsFormatted = parseFloat(g.course.credit_value.toString()).toFixed(1);

        doc.text(g.course.course_code, 60, currentY + 6);
        doc.text(g.course.course_name, 130, currentY + 6, {
          width: 200,
          height: 12,
          ellipsis: true,
        });
        doc.text(creditsFormatted, 340, currentY + 6, { width: 50, align: 'center' });
        doc.text(totalMarksFormatted, 400, currentY + 6, { width: 50, align: 'center' });
        doc.text(gradeText, 460, currentY + 6, { width: 40, align: 'center' });
        doc.text(gradePointFormatted, 510, currentY + 6, { width: 30, align: 'center' });

        currentY += 20;
      }

      // Draw final table bottom line
      doc
        .strokeColor(borderColor)
        .lineWidth(1)
        .moveTo(50, currentY)
        .lineTo(545, currentY)
        .stroke()
        .moveDown(2);

      // GPA Summaries
      const summaryY = currentY + 15;
      doc.rect(50, summaryY, 495, 55).stroke(borderColor);

      const latestGpa = gpas[gpas.length - 1];
      const sgpaVal = latestGpa ? latestGpa.semester_gpa.toFixed(2) : '0.00';
      const cgpaVal = latestGpa ? latestGpa.cumulative_gpa.toFixed(2) : '0.00';
      const totalCreditsVal = latestGpa ? latestGpa.total_credits.toFixed(1) : '0.0';

      doc
        .fontSize(9.5)
        .fillColor(primaryColor)
        .font('Helvetica-Bold')
        .text('SUMMARY OF ACADEMIC STANDING', 60, summaryY + 8);

      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(textColor)
        .text('Total Semester Credits Earned: ', 60, summaryY + 24)
        .font('Helvetica-Bold')
        .text(totalCreditsVal, 210, summaryY + 24)
        .font('Helvetica')
        .text('Semester Grade Point Average (SGPA): ', 60, summaryY + 38)
        .font('Helvetica-Bold')
        .text(sgpaVal, 260, summaryY + 38);

      doc
        .font('Helvetica')
        .text('Cumulative Grade Point Average (CGPA): ', 320, summaryY + 24)
        .font('Helvetica-Bold')
        .text(cgpaVal, 515, summaryY + 24);

      // Signatures
      const signY = summaryY + 90;
      doc.strokeColor(primaryColor).lineWidth(0.5).moveTo(380, signY).lineTo(520, signY).stroke();

      doc
        .fillColor(primaryColor)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('Registrar (Examinations)', 380, signY + 5, { align: 'center', width: 140 });

      doc
        .fillColor(textColor)
        .font('Helvetica-Oblique')
        .fontSize(8)
        .text(
          'This is an official computer-generated document. No physical signature is required.',
          50,
          signY + 35,
          { align: 'center' },
        );

      doc.end();
    });
  }

  async generateReportCardExcelBuffer(
    studentUserId: number,
    semester?: string,
    type?: string,
  ): Promise<Buffer> {
    const report = await this.getStudentReportCard(studentUserId);
    const { student, gpas } = report;
    let grades = report.grades;

    if (semester && semester !== 'all') {
      grades = grades.filter((g: any) => g.course?.semester === semester);
    }
    if (type && type !== 'all') {
      if (type === 'compulsory') {
        grades = grades.filter((g: any) => g.type === 'COMPULSORY');
      } else if (type === 'optional') {
        grades = grades.filter((g: any) => g.type !== 'COMPULSORY');
      }
    }

    const deptName = (student as any).degree?.department?.department_name || 'Unknown Department';

    // Fetch user details
    const user = await this.prisma.user.findUnique({
      where: { user_id: student.user_id },
    });
    const fullName = user ? user.full_name : 'Unknown Student';

    const latestGpa = gpas[gpas.length - 1];
    const sgpaVal = latestGpa ? latestGpa.semester_gpa.toFixed(2) : '0.00';
    const cgpaVal = latestGpa ? latestGpa.cumulative_gpa.toFixed(2) : '0.00';
    const totalCreditsVal = latestGpa ? latestGpa.total_credits.toFixed(1) : '0.0';
    const displaySemester = latestGpa ? latestGpa.semester : '1';

    // Build array-of-arrays representation
    const rows = [
      ['METROPOLITAN UNIVERSITY OF TECHNOLOGY'],
      ['Office of the Registrar (Examinations Division)'],
      ['OFFICIAL ACADEMIC TRANSCRIPT / RESULTS SHEET'],
      [],
      ['Student Name:', fullName, '', 'Enrollment Year:', student.batch || '21/22'],
      ['Registration No:', student.registration_number, '', 'Current Semester:', displaySemester],
      ['Department:', deptName, '', 'Date Generated:', new Date().toLocaleDateString()],
      [],
      ['Completed Course Unit Grades'],
      ['Semester', 'Code', 'Course Title', 'Credits', 'Marks', 'Grade', 'Grade Point'],
    ];

    for (const g of grades) {
      const isPublished = g.is_published;
      rows.push([
        `Sem ${g.course.semester}`,
        g.course.course_code,
        g.course.course_name,
        parseFloat(g.course.credit_value.toString()),
        isPublished ? g.total_marks : 'N/A',
        isPublished
          ? g.result_status === 'PROVISIONAL'
            ? `${g.grade} (Provisional)`
            : g.grade
          : 'Pending',
        isPublished ? g.grade_point : 'N/A',
      ]);
    }

    rows.push([]);
    rows.push(['SUMMARY OF ACADEMIC STANDING']);
    rows.push(['Total Credits Earned:', parseFloat(totalCreditsVal)]);
    rows.push(['Semester GPA (SGPA):', parseFloat(sgpaVal)]);
    rows.push(['Cumulative GPA (CGPA):', parseFloat(cgpaVal)]);

    // Create worksheet
    const worksheet = XLSX.utils.aoa_to_sheet(rows);

    // Apply column widths
    worksheet['!cols'] = [
      { wch: 15 }, // Semester
      { wch: 12 }, // Code
      { wch: 45 }, // Course Title
      { wch: 10 }, // Credits
      { wch: 10 }, // Marks
      { wch: 10 }, // Grade
      { wch: 12 }, // Grade Point
    ];

    // Create workbook
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Academic Report');

    // Generate buffer
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    return buffer;
  }

  async generateReportCardPdfBufferByStudentId(studentId: number): Promise<Buffer> {
    const student = await this.prisma.student.findUnique({
      where: { student_id: studentId },
    });
    if (!student) {
      throw new NotFoundException(`Student with ID ${studentId} not found`);
    }
    return this.generateReportCardPdfBuffer(student.user_id);
  }

  async getCombinedCourseMarks(courseId: number) {
    const course = await this.prisma.course.findUnique({
      where: { course_id: courseId },
      include: {
        department: true,
        lecturers: {
          include: {
            lecturer: {
              include: {
                user: true,
              },
            },
          },
        },
      },
    });

    if (!course) {
      throw new NotFoundException(`Course with ID ${courseId} not found`);
    }

    // Get all registered students
    const registrations = await this.prisma.courseRegistration.findMany({
      where: { course_id: courseId },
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
      orderBy: {
        student: {
          registration_number: 'asc',
        },
      },
    });

    // Get all exams for this course
    const exams = await this.prisma.exam.findMany({
      where: { course_id: courseId },
      orderBy: { exam_date: 'asc' },
    });

    // Get all exam marks for these exams
    const marks = await this.prisma.examMark.findMany({
      where: {
        exam_id: { in: exams.map((e) => e.exam_id) },
      },
    });

    // Get compiled course grades (if any)
    const grades = await this.prisma.studentCourseGrade.findMany({
      where: { course_id: courseId },
    });

    // Build student rows
    const studentsData = registrations.map((reg) => {
      const student = reg.student;
      const studentMarks: Record<number, number> = {};

      // Gather marks
      exams.forEach((exam) => {
        const mark = marks.find(
          (m) => m.student_id === student.student_id && m.exam_id === exam.exam_id,
        );
        if (mark) {
          studentMarks[exam.exam_id] = mark.marks_obtained;
        }
      });

      // Find compiled grade
      const compiled = grades.find((g) => g.student_id === student.student_id);

      return {
        studentId: student.student_id,
        registrationNumber: student.registration_number,
        fullName: student.user.full_name,
        marks: studentMarks,
        caTotal: compiled?.continuous_assessment_marks || 0,
        finalTotal: compiled?.final_exam_marks || 0,
        totalPercentage: compiled?.total_marks || 0,
        grade: compiled?.grade || '-',
        gradePoint: compiled?.grade_point || 0,
      };
    });

    return {
      course: {
        courseId: course.course_id,
        courseCode: course.course_code,
        courseName: course.course_name,
        creditValue: parseFloat(course.credit_value.toString()),
        semester: course.semester,
        academicYear: registrations[0]?.student?.batch || '21/22',
        departmentName: course.department.department_name,
        lecturers:
          course.lecturers.map((l) => l.lecturer.user.full_name).join(', ') || 'Unassigned',
      },
      exams: exams.map((e) => ({
        examId: e.exam_id,
        examTitle: e.exam_title,
        examType: e.exam_type,
        totalMarks: e.total_marks,
      })),
      students: studentsData,
    };
  }

  async generateCombinedCourseMarksExcel(courseId: number) {
    const data = await this.getCombinedCourseMarks(courseId);

    const rows: any[][] = [
      ['METROPOLITAN UNIVERSITY OF TECHNOLOGY'],
      ['Office of the Registrar (Examinations Division)'],
      ['COMBINED COURSE EVALUATION SHEET'],
      [],
      ['Course Code:', data.course.courseCode, '', 'Course Title:', data.course.courseName],
      ['Academic Year:', data.course.academicYear, '', 'Semester:', data.course.semester],
      ['Lecturer(s):', data.course.lecturers, '', 'Department:', data.course.departmentName],
      [],
    ];

    // Build header row: Index No, Reg No, Student Name, [Exams...], CA Total, Final Total, Total %, Grade
    const header = ['Index No', 'Registration No', 'Student Name'];
    data.exams.forEach((ex) => {
      header.push(`${ex.examTitle} (${ex.examType} - Max ${ex.totalMarks})`);
    });
    header.push('CA Total', 'Final Total', 'Overall %', 'Grade');
    rows.push(header);

    // Build student rows
    data.students.forEach((student) => {
      const row: any[] = [`IDX-${student.studentId}`, student.registrationNumber, student.fullName];
      data.exams.forEach((ex) => {
        const mark = student.marks[ex.examId];
        row.push(mark !== undefined ? mark : '-');
      });
      row.push(student.caTotal, student.finalTotal, student.totalPercentage, student.grade);
      rows.push(row);
    });

    const worksheet = XLSX.utils.aoa_to_sheet(rows);

    // Apply column widths
    const cols = [
      { wch: 12 }, // Index No
      { wch: 15 }, // Reg No
      { wch: 30 }, // Name
    ];
    data.exams.forEach(() => {
      cols.push({ wch: 25 }); // Exam columns
    });
    cols.push({ wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 10 });
    worksheet['!cols'] = cols;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Evaluation Sheet');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const fileName = `${data.course.courseCode.replace(/[^a-zA-Z0-9-]/g, '_')}_combined_results.xlsx`;

    return { buffer, fileName };
  }

  async toggleGradeResultWithheld(gradeId: number, executorId: number, isWithheld?: boolean) {
    const grade = await this.prisma.studentCourseGrade.findUnique({
      where: { grade_id: gradeId },
    });

    if (!grade) {
      throw new NotFoundException(`Student grade with ID ${gradeId} not found`);
    }

    const nextStatus =
      isWithheld !== undefined
        ? isWithheld
          ? 'WITHHELD'
          : 'NORMAL'
        : grade.result_status === 'WITHHELD'
          ? 'NORMAL'
          : 'WITHHELD';

    const updated = await this.prisma.studentCourseGrade.update({
      where: { grade_id: gradeId },
      data: {
        result_status: nextStatus,
      },
    });

    await this.auditService.logAction(
      executorId,
      nextStatus === 'WITHHELD' ? 'RESULT_WITHHELD' : 'RESULT_UNWITHHELD',
      'student_course_grades',
      gradeId.toString(),
      grade,
      updated,
    );

    return updated;
  }

  async recordExamViolation(
    studentId: number,
    academicYear: number,
    semester: string,
    reason: string | undefined,
    executorUserId: number,
  ) {
    const student = await this.prisma.student.findUnique({
      where: { student_id: studentId },
      include: { user: true, degree: true },
    });
    if (!student) {
      throw new NotFoundException(`Student with ID ${studentId} not found`);
    }

    const violation = await this.prisma.examViolation.upsert({
      where: {
        student_id_academic_year_semester: {
          student_id: studentId,
          academic_year: academicYear,
          semester,
        },
      },
      update: {
        reason,
        recorded_by_id: executorUserId,
      },
      create: {
        student_id: studentId,
        academic_year: academicYear,
        semester,
        reason,
        recorded_by_id: executorUserId,
      },
    });

    const coursesInSem = await this.prisma.course.findMany({
      where: {
        degrees: { some: { degree_id: student.degree_id } },
        semester,
      },
    });

    const courseIds = coursesInSem.map((c) => c.course_id);

    await this.prisma.studentCourseGrade.updateMany({
      where: {
        student_id: studentId,
        course_id: { in: courseIds },
      },
      data: {
        is_violated: true,
        is_held: true,
        result_status: 'VIOLATED',
        grade_point: 0.0,
      },
    });

    for (const course of coursesInSem) {
      const maxReg = await this.prisma.courseRegistration.findFirst({
        where: { student_id: studentId, course_id: course.course_id },
        orderBy: { attempt_number: 'desc' },
      });
      const nextAttempt = maxReg ? maxReg.attempt_number + 1 : 2;

      await this.prisma.courseRegistration.upsert({
        where: {
          unique_student_course_attempt: {
            student_id: studentId,
            course_id: course.course_id,
            attempt_number: nextAttempt,
          },
        },
        update: {
          attempt_type: 'REPEAT_VIOLATION',
          is_held: false,
        },
        create: {
          student_id: studentId,
          course_id: course.course_id,
          attempt_number: nextAttempt,
          attempt_type: 'REPEAT_VIOLATION',
          is_held: false,
        },
      });

      await this.prisma.studentCourseGrade.upsert({
        where: {
          unique_student_course_grade_attempt: {
            student_id: studentId,
            course_id: course.course_id,
            attempt_number: nextAttempt,
          },
        },
        update: {
          attempt_type: 'REPEAT_VIOLATION',
          max_allowed_grade: 'C',
          is_violated: false,
          is_held: false,
        },
        create: {
          student_id: studentId,
          course_id: course.course_id,
          attempt_number: nextAttempt,
          attempt_type: 'REPEAT_VIOLATION',
          max_allowed_grade: 'C',
          grade: 'Pending',
          grade_point: 0.0,
        },
      });
    }

    const nextSem = this.getNextSemester(semester);
    if (nextSem) {
      const nextSemCourses = await this.prisma.course.findMany({
        where: {
          degrees: { some: { degree_id: student.degree_id } },
          semester: nextSem,
        },
      });
      const nextSemCourseIds = nextSemCourses.map((c) => c.course_id);

      await this.prisma.courseRegistration.updateMany({
        where: {
          student_id: studentId,
          course_id: { in: nextSemCourseIds },
        },
        data: {
          is_held: true,
        },
      });

      await this.prisma.studentCourseGrade.updateMany({
        where: {
          student_id: studentId,
          course_id: { in: nextSemCourseIds },
        },
        data: {
          is_held: true,
        },
      });

      for (const course of nextSemCourses) {
        const maxReg = await this.prisma.courseRegistration.findFirst({
          where: { student_id: studentId, course_id: course.course_id },
          orderBy: { attempt_number: 'desc' },
        });
        const nextAttempt = maxReg ? maxReg.attempt_number + 1 : 2;

        await this.prisma.courseRegistration.upsert({
          where: {
            unique_student_course_attempt: {
              student_id: studentId,
              course_id: course.course_id,
              attempt_number: nextAttempt,
            },
          },
          update: {
            attempt_type: 'HELD_RETAKE',
            is_held: false,
          },
          create: {
            student_id: studentId,
            course_id: course.course_id,
            attempt_number: nextAttempt,
            attempt_type: 'HELD_RETAKE',
            is_held: false,
          },
        });

        await this.prisma.studentCourseGrade.upsert({
          where: {
            unique_student_course_grade_attempt: {
              student_id: studentId,
              course_id: course.course_id,
              attempt_number: nextAttempt,
            },
          },
          update: {
            attempt_type: 'HELD_RETAKE',
            max_allowed_grade: null,
            is_violated: false,
            is_held: false,
          },
          create: {
            student_id: studentId,
            course_id: course.course_id,
            attempt_number: nextAttempt,
            attempt_type: 'HELD_RETAKE',
            max_allowed_grade: null,
            grade: 'Pending',
            grade_point: 0.0,
          },
        });
      }
    }

    await this.auditService.logAction(
      executorUserId,
      'EXAM_VIOLATION_MARK',
      'exam_violations',
      violation.violation_id.toString(),
      null,
      { studentId, academicYear, semester, reason },
    );

    return {
      success: true,
      message: `Exam violation recorded for student ${student.registration_number} in Semester ${semester}.`,
      data: violation,
    };
  }

  private getNextSemester(semester: string): string | null {
    const map: Record<string, string> = {
      '1.1': '1.2',
      '1.2': '2.1',
      '2.1': '2.2',
      '2.2': '3.1',
      '3.1': '3.2',
      '3.2': '4.1',
      '4.1': '4.2',
    };
    return map[semester] || null;
  }
}
