import { Test, TestingModule } from '@nestjs/testing';
import { ResultsService } from './results.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BadRequestException } from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service';
import { MarksService } from '../marks/marks.service';
import { ResultsUpdatesService } from './results-updates.service';

describe('ResultsService', () => {
  let service: ResultsService;
  let marksService: MarksService;
  let prisma: PrismaService;
  const notifyCaUpdated = jest.fn();

  const mockNotificationsService = {
    sendResultsPublishedNotifications: jest.fn().mockResolvedValue(true),
    sendRegistrationOpenedNotifications: jest.fn().mockResolvedValue(true),
  };

  const mockPrismaService = {
    student: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    course: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    courseRegistration: { findMany: jest.fn().mockResolvedValue([]) },
    coursePublishingProgress: { upsert: jest.fn() },
    lecturer: { findUnique: jest.fn() },
    exam: { findMany: jest.fn() },
    examMark: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
    },
    examViolation: { findMany: jest.fn().mockResolvedValue([]) },
    studentCourseGrade: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    studentSemesterGpa: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    department: {
      findUnique: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((operations) =>
      typeof operations === 'function' ? operations(mockPrismaService) : Promise.all(operations),
    ),
  };

  const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ResultsService,
        MarksService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: ResultsUpdatesService, useValue: { notifyCaUpdated } },
      ],
    }).compile();

    service = module.get<ResultsService>(ResultsService);
    marksService = module.get<MarksService>(MarksService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('publishResults', () => {
    it('should throw BadRequestException if no students are registered in the semester', async () => {
      mockPrismaService.student.findMany.mockResolvedValue([]);

      await expect(service.publishResults(2026, '1.1', 99)).rejects.toThrow(BadRequestException);
    });

    it('should exclude non-GPA courses from GPA calculations and lock course grades', async () => {
      // 1 registered student
      mockPrismaService.student.findMany.mockResolvedValue([
        { student_id: 5, user_id: 10, academic_year: 2026, semester: '1.1' },
      ]);

      // Student course grades: CS-101 (3 credits, GP 4.0 - A), CS-102 (4 credits, GP 3.0 - B)
      const mockGrades = [
        {
          grade_id: 1,
          student_id: 5,
          grade_point: 4.0,
          course: { credit_value: 3, academic_year: 2026, semester: '1.1' },
        },
        {
          grade_id: 2,
          student_id: 5,
          grade_point: 3.0,
          course: { credit_value: 4, academic_year: 2026, semester: '1.1' },
        },
        {
          grade_id: 3,
          student_id: 5,
          grade_point: 0,
          course: { credit_value: 2, academic_year: 2026, semester: '1.1', is_gpa: false },
        },
      ];
      mockPrismaService.studentCourseGrade.findMany.mockResolvedValue(mockGrades);
      mockPrismaService.studentSemesterGpa.upsert.mockResolvedValue({
        gpa_id: 12,
      });

      const result = await service.publishResults(2026, '1.1', 99);

      expect(result.success).toBe(true);
      expect(result.count).toBe(1);

      // SGPA check: (4.0 * 3 + 3.0 * 4) / 7 = (12 + 12) / 7 = 24 / 7 = 3.428...
      expect(prisma.studentSemesterGpa.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            semester_gpa: expect.closeTo(3.43, 2),
            cumulative_gpa: expect.closeTo(3.43, 2),
            total_credits: 7,
            is_published: true,
            is_locked: true,
          }),
        }),
      );

      // Verify course grades are updated to published and locked
      expect(prisma.studentCourseGrade.updateMany).toHaveBeenCalledWith({
        where: {
          student_id: 5,
          course: {
            semester: '1.1',
          },
        },
        data: {
          is_published: true,
          is_locked: true,
        },
      });
    });
  });

  it('publishes a corrected final grade after department head and staff review', async () => {
    const lecturer = { lecturer_id: 2, department_id: 1, is_head: false };
    const head = { lecturer_id: 3, department_id: 1, is_head: true };
    const course = {
      course_id: 10,
      course_code: 'CS101',
      course_name: 'Intro to Programming',
      credit_value: 3,
      semester: '1.1',
      department_id: 1,
      lecturers: [lecturer],
      exams: [{ exam_id: 1, exam_type: 'FINAL' }],
      marks_config: {},
      result_submission_status: 'DRAFT',
    };
    const grade = {
      grade_id: 1,
      student_id: 5,
      course_id: 10,
      attempt_number: 1,
      is_published: false,
      course,
    };
    const exam = { exam_id: 1, exam_type: 'FINAL', total_marks: 100 };
    const mark = { marks_obtained: 0 };
    const initialMarks = { 1: 70 };
    const correctedMarks = { 1: 80 };
    mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 5 });
    mockPrismaService.studentSemesterGpa.findMany.mockResolvedValue([]);
    mockPrismaService.courseRegistration.findMany.mockResolvedValue([{ student_id: 5, course }]);
    mockPrismaService.lecturer.findUnique.mockImplementation(async ({ where }) =>
      where.user_id === 3 ? head : lecturer,
    );
    mockPrismaService.exam.findMany.mockResolvedValue([exam]);
    mockPrismaService.examMark.findUnique.mockResolvedValue(mark);
    mockPrismaService.examMark.upsert.mockImplementation(async ({ update }) =>
      Object.assign(mark, update),
    );
    mockPrismaService.studentCourseGrade.findMany.mockImplementation(async () => [grade]);
    mockPrismaService.studentCourseGrade.upsert.mockImplementation(async ({ update }) =>
      Object.assign(grade, update),
    );
    mockPrismaService.course.findUnique.mockResolvedValue(course);
    mockPrismaService.course.update.mockImplementation(async ({ data }) =>
      Object.assign(course, data),
    );
    mockPrismaService.studentCourseGrade.updateMany.mockImplementation(async ({ data }) => {
      Object.assign(grade, data);
      return { count: 1 };
    });

    await marksService.submitFirstMarking(10, { marks: { 5: initialMarks } }, 2, true);
    await marksService.submitSecondMarking(10, { marks: { 5: correctedMarks } });
    expect(prisma.coursePublishingProgress.upsert).toHaveBeenCalledWith({
      where: { course_id: 10 },
      update: { second_marking_submitted: true },
      create: { course_id: 10, second_marking_submitted: true },
    });
    await marksService.submitCourseGrid(
      10,
      { marks: [{ studentId: 5, examMarks: initialMarks }], submissionType: 'FINAL' },
      2,
      true,
    );
    expect(grade).toMatchObject({ grade: 'B', total_marks: 70, is_published: false });
    await expect(marksService.headApproveCourse(10, 2)).rejects.toThrow('Only department heads');
    expect(course.result_submission_status).toBe('SUBMITTED_FINAL');

    await marksService.headApproveCourse(10, 3);
    await expect(marksService.staffApproveCourse(10)).rejects.toThrow('marked as received');
    await marksService.staffReceiveCourse(10);
    await marksService.staffRejectCourse(10, 'Verify total');
    expect(course.result_submission_status).toBe('REJECTED_BY_STAFF');

    await marksService.submitCourseGrid(
      10,
      { marks: [{ studentId: 5, examMarks: correctedMarks }], submissionType: 'FINAL' },
      2,
      true,
    );
    await marksService.headApproveCourse(10, 3);
    const before = await service.getStudentReportCard(10);
    expect(before.grades[0]).toMatchObject({
      grade: 'Pending',
      total_marks: 0,
      grade_point: 0,
      is_published: false,
      attempts: { proper: null, repeat_1: null, repeat_2: null },
    });
    expect(prisma.studentCourseGrade.updateMany).not.toHaveBeenCalled();

    await marksService.staffReceiveCourse(10);
    await marksService.staffApproveCourse(10);

    const after = await service.getStudentReportCard(10);
    expect(after.grades[0]).toMatchObject({
      grade: 'A-',
      total_marks: 80,
      is_published: true,
      attempts: { proper: { grade: 'A-', marks: 80, grade_point: 3.7, is_published: true } },
    });
    expect(prisma.studentCourseGrade.updateMany).toHaveBeenCalledWith({
      where: { course_id: 10, result_status: 'FINAL' },
      data: { is_published: true, is_locked: true, result_status: 'FINAL' },
    });
  });

  it.each([false, true])(
    'protects draft repeats when CA publication is %s',
    async (caPublished) => {
      const course = {
        course_id: 10,
        semester: '1.1',
        credit_value: 3,
        ca_published: caPublished,
        exams: [],
      };
      mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 5 });
      mockPrismaService.studentSemesterGpa.findMany.mockResolvedValue([]);
      mockPrismaService.courseRegistration.findMany.mockResolvedValue([]);
      mockPrismaService.studentCourseGrade.findMany.mockResolvedValue([
        {
          course_id: 10,
          course,
          attempt_number: 1,
          is_published: true,
          grade: 'D',
          grade_point: 1,
          total_marks: 45,
        },
        {
          course_id: 10,
          course,
          attempt_number: 2,
          is_published: false,
          grade: 'C',
          grade_point: 2,
          total_marks: 60,
        },
        {
          course_id: 10,
          course,
          attempt_number: 3,
          is_published: false,
          grade: 'C',
          grade_point: 2,
          total_marks: 65,
          continuous_assessment_marks: 25,
        },
      ]);

      const report = await service.getStudentReportCard(10);

      expect(report.grades[0]).toMatchObject({
        grade: 'Pending',
        total_marks: 0,
        grade_point: 0,
        continuous_assessment_marks: caPublished ? 25 : 0,
        formatted_ca: caPublished ? '25 out of 40' : '0 out of 40',
        attempts: {
          proper: { grade: 'D', marks: 45, grade_point: 1, is_published: true },
          repeat_1: null,
          repeat_2: null,
        },
        attempt_history: [
          { attempt_number: 1, result: { grade: 'D', marks: 45 } },
          { attempt_number: 2, result: null },
          { attempt_number: 3, result: null },
        ],
      });
    },
  );

  it('reports the lecturer’s contributing CA allocations instead of the default 40', async () => {
    const course = {
      course_id: 10,
      semester: '1.1',
      credit_value: 3,
      ca_published: true,
      exams: [
        { exam_id: 1, exam_type: 'CA' },
        { exam_id: 2, exam_type: 'CA' },
        { exam_id: 3, exam_type: 'CA' },
        { exam_id: 4, exam_type: 'FINAL' },
      ],
      marks_config: JSON.stringify({
        weights: { 1: 20, 2: 30, 3: 10, 4: 50 },
        contributes: { 3: false },
      }),
    };
    mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 5 });
    mockPrismaService.studentSemesterGpa.findMany.mockResolvedValue([]);
    mockPrismaService.courseRegistration.findMany.mockResolvedValue([]);
    mockPrismaService.studentCourseGrade.findMany.mockResolvedValue([
      { course_id: 10, course, continuous_assessment_marks: 23, is_published: false },
    ]);

    const report = await service.getStudentReportCard(10);

    expect(report.grades[0]).toMatchObject({
      continuous_assessment_marks: 23,
      max_ca_weight: 50,
      formatted_ca: '23 out of 50',
    });
  });

  it('updates published CA when an allocation is saved and keeps draft CA unpublished', async () => {
    const course = {
      course_id: 10,
      semester: '1.1',
      credit_value: 3,
      ca_published: false,
      marks_config: { weights: { 1: 20, 2: 30, 3: 50 }, publishedCaWeight: undefined },
      lecturers: [{ lecturer_id: 2 }],
      exams: [
        { exam_id: 1, exam_type: 'CA', total_marks: 100 },
        { exam_id: 2, exam_type: 'CA', total_marks: 100 },
        { exam_id: 3, exam_type: 'FINAL', total_marks: 100 },
      ],
    };
    const grade = { course_id: 10, course, is_published: false };
    mockPrismaService.lecturer.findUnique.mockResolvedValue({ lecturer_id: 2 });
    mockPrismaService.course.findUnique.mockResolvedValue(course);
    mockPrismaService.course.update.mockImplementation(async ({ data }) =>
      Object.assign(course, data),
    );
    mockPrismaService.examMark.findMany.mockResolvedValue([
      { student_id: 5, exam_id: 1, marks_obtained: 40 },
      { student_id: 5, exam_id: 2, marks_obtained: 50 },
    ]);
    mockPrismaService.studentCourseGrade.upsert.mockImplementation(async ({ update }) =>
      Object.assign(grade, update),
    );
    mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 5 });
    mockPrismaService.studentSemesterGpa.findMany.mockResolvedValue([]);
    mockPrismaService.courseRegistration.findMany.mockResolvedValue([
      { student_id: 5, course_id: 10, attempt_number: 1, course },
    ]);
    mockPrismaService.studentCourseGrade.findMany.mockResolvedValue([grade]);

    await marksService.updateCourseConfig(10, { weights: { 1: 10, 2: 30, 3: 60 } }, 99, true);
    expect(course.ca_published).toBe(false);
    expect(prisma.studentCourseGrade.upsert).not.toHaveBeenCalled();
    expect(notifyCaUpdated).not.toHaveBeenCalled();

    await marksService.updateCourseConfig(10, { weights: { 1: 20, 2: 30, 3: 50 } }, 99, true);
    await marksService.publishCourseCA(10, 99);
    expect((await service.getStudentReportCard(10)).grades[0]).toMatchObject({
      formatted_ca: '23 out of 50',
    });

    await marksService.updateCourseConfig(10, { weights: { 1: 30, 2: 20, 3: 50 } }, 99, true);
    expect((await service.getStudentReportCard(10)).grades[0]).toMatchObject({
      formatted_ca: '22 out of 50',
    });

    await marksService.updateCourseConfig(10, { weights: { 1: 20, 2: 40, 3: 40 } }, 99, true);
    expect(notifyCaUpdated).toHaveBeenLastCalledWith([5]);
    expect(notifyCaUpdated).toHaveBeenCalledTimes(3);
    expect((await service.getStudentReportCard(10)).grades[0]).toMatchObject({
      formatted_ca: '28 out of 60',
    });
  });

  describe('generateReportCardExcelBuffer', () => {
    it('should generate an Excel sheet buffer with student grades and summaries', async () => {
      mockPrismaService.courseRegistration.findMany.mockResolvedValue([]);
      // Mock student report card query
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 5,
        user_id: 10,
        registration_number: 'REG001',
        department_id: 1,
        academic_year: 2026,
        semester: '1.1',
      });

      mockPrismaService.studentSemesterGpa.findMany.mockResolvedValue([
        {
          gpa_id: 1,
          student_id: 5,
          academic_year: 2026,
          semester: '1.1',
          semester_gpa: 3.5,
          cumulative_gpa: 3.5,
          total_credits: 6,
          is_published: true,
        },
      ]);

      mockPrismaService.studentCourseGrade.findMany.mockResolvedValue([
        {
          grade_id: 1,
          student_id: 5,
          course_id: 1,
          total_marks: 80,
          grade: 'A',
          grade_point: 4.0,
          is_published: true,
          course: {
            course_code: 'CS101',
            course_name: 'Intro to Programming',
            credit_value: 3,
            academic_year: 2026,
            semester: '1.1',
            exams: [],
          },
        },
      ]);

      // Mock user and department lookup
      const mockDepartment = { department_id: 1, department_name: 'Computer Science' };
      const mockUser = { user_id: 10, full_name: 'Jane Doe', email: 'jane@example.com' };

      mockPrismaService.department.findUnique.mockResolvedValue(mockDepartment);
      mockPrismaService.user.findUnique.mockResolvedValue(mockUser);

      const buffer = await service.generateReportCardExcelBuffer(10);
      expect(buffer).toBeInstanceOf(Buffer);
      expect(buffer.length).toBeGreaterThan(0);
    });
  });
});
