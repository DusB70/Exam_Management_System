import { Test, TestingModule } from '@nestjs/testing';
import { RegistrationsService } from './registrations.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('RegistrationsService', () => {
  let service: RegistrationsService;
  let prisma: PrismaService;
  let audit: AuditService;

  const mockPrismaService = {
    student: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    course: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    courseDegree: {
      findUnique: jest.fn(),
    },
    courseSpecialization: {
      findMany: jest.fn(),
    },
    degreeSemesterLimit: {
      findFirst: jest.fn(),
    },
    studentCourseGrade: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    medicalSubmission: { findMany: jest.fn().mockResolvedValue([]) },
    courseRegistration: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    registrationPeriod: {
      findFirst: jest.fn(),
    },
    $transaction: jest.fn((cb) => cb(mockPrismaService)),
  };

  const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RegistrationsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<RegistrationsService>(RegistrationsService);
    prisma = module.get<PrismaService>(PrismaService);
    audit = module.get<AuditService>(AuditService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('registerCourses', () => {
    it('should throw NotFoundException if student profile does not exist', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue(null);

      await expect(service.registerCourses(1, { courseIds: [10] })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if no courses selected', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 1 });

      await expect(service.registerCourses(1, { courseIds: [] })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if registration window is closed or suspended', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        academic_year: 2026,
        semester: 1,
      });
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue(null);

      await expect(service.registerCourses(1, { courseIds: [10] })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if any selected course does not exist', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        academic_year: 2026,
        semester: 1,
      });
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({
        period_id: 5,
        status: 'OPEN',
      });
      mockPrismaService.course.findMany.mockResolvedValue([{ course_id: 10, credit_value: 3 }]); // Only returns 1 course instead of 2

      await expect(service.registerCourses(1, { courseIds: [10, 11] })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should reject a course from a different semester', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        degree_id: 2,
      });
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({
        period_id: 5,
        status: 'OPEN',
        semester: '1.1',
      });
      mockPrismaService.course.findMany.mockResolvedValue([
        {
          course_id: 10,
          course_code: 'CS-101',
          semester: '1.2',
          specialization_id: null,
          credit_value: 3,
        },
      ]);
      mockPrismaService.courseDegree.findUnique.mockResolvedValue({ degree_id: 2 });
      mockPrismaService.courseSpecialization.findMany.mockResolvedValue([]);

      await expect(service.registerCourses(1, { courseIds: [10] })).rejects.toThrow(
        'Course CS-101 is not offered for your semester, degree, or specialization.',
      );
      expect(prisma.courseRegistration.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException if compulsory courses are not included in registration', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        degree_id: 2,
      });
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({
        period_id: 5,
        status: 'OPEN',
        semester: '1.1',
      });

      jest.spyOn(service, 'getEligibleCourses').mockResolvedValue([
        {
          course_id: 10,
          course_code: 'CS-101',
          semester: '1.1',
          credit_value: 3,
          is_compulsory: true,
        } as any,
      ]);

      mockPrismaService.course.findMany.mockResolvedValue([
        {
          course_id: 11,
          course_code: 'CS-102',
          semester: '1.1',
          specialization_id: null,
          credit_value: 3,
        },
      ]);
      mockPrismaService.courseDegree.findUnique.mockResolvedValue({
        course_id: 11,
        degree_id: 2,
        status: 'OPTIONAL',
      });
      mockPrismaService.courseSpecialization.findMany.mockResolvedValue([]);

      await expect(service.registerCourses(1, { courseIds: [11] })).rejects.toThrow(
        'Compulsory courses cannot be removed and must be included in your registration.',
      );
    });

    it('should register for course successfully and log audit', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        degree_id: 2,
      });
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({
        period_id: 5,
        status: 'OPEN',
        semester: '1.1',
      });
      mockPrismaService.courseRegistration.findMany.mockResolvedValue([]);
      mockPrismaService.course.findMany.mockResolvedValue([
        {
          course_id: 10,
          course_code: 'CS-101',
          semester: '1.1',
          specialization_id: null,
          degrees: [{ degree_id: 2, status: 'COMPULSORY' }],
          credit_value: 3,
        },
      ]);
      mockPrismaService.courseDegree.findUnique.mockResolvedValue({ degree_id: 2 });
      mockPrismaService.courseSpecialization.findMany.mockResolvedValue([]);
      mockPrismaService.courseRegistration.findFirst.mockResolvedValue(null);
      mockPrismaService.courseRegistration.create.mockResolvedValue({
        registration_id: 99,
        student_id: 1,
        course_id: 10,
      });

      const result = await service.registerCourses(1, { courseIds: [10] });

      expect(result).toHaveLength(1);
      expect(result[0].registration_id).toBe(99);
      expect(prisma.courseRegistration.create).toHaveBeenCalled();
      expect(audit.logAction).toHaveBeenCalledWith(
        1,
        'REGISTRATION_ADD',
        'course_registrations',
        '99',
        null,
        expect.any(Object),
      );
    });
  });

  describe('repeat registration', () => {
    const course = {
      course_id: 10,
      course_code: 'CS-101',
      course_name: 'Computer Science',
      credit_value: 3,
      semester: '1.1',
    };
    const failedGrade = {
      course_id: 10,
      course,
      grade: 'D',
      grade_point: 1,
      attempt_number: 1,
      is_published: true,
    };

    beforeEach(() => {
      mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 1 });
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({ period_id: 5 });
      mockPrismaService.course.findUnique.mockResolvedValue(course);
      mockPrismaService.courseRegistration.findMany.mockResolvedValue([
        { course_id: 10, attempt_number: 1 },
      ]);
      mockPrismaService.courseRegistration.findFirst.mockResolvedValue({ attempt_number: 1 });
      mockPrismaService.medicalSubmission.findMany.mockResolvedValue([]);
    });

    it('lists a published failure and registers the next attempt with a C grade cap', async () => {
      mockPrismaService.studentCourseGrade.findMany.mockResolvedValue([failedGrade]);
      mockPrismaService.courseRegistration.create.mockResolvedValue({ registration_id: 99 });

      await expect(service.getRepeatEligibleCourses(1)).resolves.toMatchObject({
        eligibleCourses: [{ course_id: 10, previous_grade: 'D', next_attempt_number: 2 }],
      });
      await expect(service.registerRepeatCourse(1, 10)).resolves.toMatchObject({
        registration_id: 99,
      });

      expect(prisma.studentCourseGrade.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          attempt_number: 2,
          attempt_type: 'REPEAT_1',
          max_allowed_grade: 'C',
        }),
      });
    });

    it.each([
      ['an unpublished result', [{ ...failedGrade, is_published: false }]],
      ['a passing result', [{ ...failedGrade, grade: 'C', grade_point: 2 }]],
      [
        'a pending repeat',
        [{ ...failedGrade, attempt_number: 2, is_published: false, grade: 'Pending' }, failedGrade],
      ],
      ['an exhausted course', [{ ...failedGrade, attempt_number: 3 }, failedGrade]],
      ['no previous result', []],
    ])('rejects %s in both listing and submission', async (_scenario, grades) => {
      mockPrismaService.studentCourseGrade.findMany.mockResolvedValue(grades);

      await expect(service.getRepeatEligibleCourses(1)).resolves.toMatchObject({
        eligibleCourses: [],
      });
      await expect(service.registerRepeatCourse(1, 10)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.courseRegistration.create).not.toHaveBeenCalled();
    });

    it('rejects a subsequent repeat if the registered attempt has no grade row yet', async () => {
      mockPrismaService.studentCourseGrade.findMany.mockResolvedValue([failedGrade]);
      const registration = { course_id: 10, attempt_number: 2 };
      mockPrismaService.courseRegistration.findMany.mockResolvedValue([registration]);
      mockPrismaService.courseRegistration.findFirst.mockResolvedValue(registration);

      await expect(service.getRepeatEligibleCourses(1)).resolves.toMatchObject({
        eligibleCourses: [],
      });
      await expect(service.registerRepeatCourse(1, 10)).rejects.toThrow('not eligible');
      expect(prisma.courseRegistration.create).not.toHaveBeenCalled();
    });

    it('lets an approved medical use only the medical/repeat window without a failed grade', async () => {
      const registration = { course_id: 10, attempt_number: 1, course };
      mockPrismaService.courseRegistration.findMany.mockResolvedValue([registration]);
      mockPrismaService.courseRegistration.findFirst.mockResolvedValue(registration);
      mockPrismaService.courseRegistration.create.mockResolvedValue({ registration_id: 99 });
      mockPrismaService.studentCourseGrade.findMany.mockResolvedValue([]);
      mockPrismaService.medicalSubmission.findMany.mockResolvedValue([
        { subjects: [{ course_id: 10, attempt_number: 1 }] },
      ]);

      mockPrismaService.registrationPeriod.findFirst.mockImplementation(async ({ where }) =>
        where.window_type === 'SEMESTER_REGISTRATION' ? { period_id: 5 } : null,
      );
      await expect(service.registerRepeatCourse(1, 10)).rejects.toThrow(
        'window is currently closed',
      );
      expect(prisma.courseRegistration.create).not.toHaveBeenCalled();

      mockPrismaService.registrationPeriod.findFirst.mockImplementation(async ({ where }) =>
        where.window_type === 'MEDICAL_REPEAT_REGISTRATION' ? { period_id: 6 } : null,
      );
      await expect(service.registerCourses(1, { courseIds: [10] })).rejects.toThrow(
        'window is closed',
      );
      await expect(service.getRepeatEligibleCourses(1)).resolves.toMatchObject({
        eligibleCourses: [{ course_id: 10, registration_kind: 'MEDICAL', max_allowed_grade: null }],
      });
      await service.registerRepeatCourse(1, 10);
      expect(prisma.courseRegistration.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ attempt_number: 2, attempt_type: 'MEDICAL' }),
      });
    });
  });

  it('bases progression on released GPAs and labels an unpublished semester pending', async () => {
    mockPrismaService.student.findMany
      .mockResolvedValueOnce([
        {
          student_id: 1,
          semester_gpas: [
            { semester: '1.1', semester_gpa: 1.5, total_credits: 15, is_published: true },
            { semester: '1.2', semester_gpa: 4, total_credits: 15, is_published: false },
          ],
        },
      ])
      .mockResolvedValueOnce([]);

    const result = await service.evaluateProgression('25/26', '2.1', ['1.1', '1.2']);

    expect(result.students).toEqual([
      expect.objectContaining({
        consideredDetails: [
          { semester: '1.1', gpa: 1.5, credits: 15, isReleased: true },
          { semester: '1.2', gpa: null, credits: 0, isReleased: false },
        ],
        calculatedCgpa: 1.5,
        recommendedAction: 'HOLD_REMEDIATION',
      }),
    ]);
  });

  it('moves promoted students to the target semester and keeps remediation students in place', async () => {
    mockPrismaService.student.update
      .mockResolvedValueOnce({
        student_id: 1,
        current_semester: '2.1',
        progression_status: 'REGULAR',
      })
      .mockResolvedValueOnce({
        student_id: 2,
        current_semester: '1.2',
        progression_status: 'HOLD_REMEDIATION',
      });

    const result = await service.executePromotion(
      '25/26',
      '2.1',
      [
        { studentId: 1, action: 'PROMOTE' },
        { studentId: 2, action: 'HOLD_REMEDIATION' },
      ],
      99,
    );

    expect(result.students).toMatchObject([
      { studentId: 1, newSemester: '2.1', progressionStatus: 'REGULAR' },
      { studentId: 2, newSemester: '1.2', progressionStatus: 'HOLD_REMEDIATION' },
    ]);
    expect(prisma.student.update).toHaveBeenLastCalledWith({
      where: { student_id: 2 },
      data: { progression_status: 'HOLD_REMEDIATION', target_re_evaluation_sem: '2.2' },
      include: { user: true },
    });
  });

  describe('dropCourse', () => {
    it('should throw NotFoundException if registration record does not exist', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 1 });
      mockPrismaService.courseRegistration.findUnique.mockResolvedValue(null);

      await expect(service.dropCourse(1, 99)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if student does not own registration', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 1 });
      mockPrismaService.courseRegistration.findUnique.mockResolvedValue({
        registration_id: 99,
        student_id: 2, // Different student
      });

      await expect(service.dropCourse(1, 99)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if window is closed', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        academic_year: 2026,
        semester: 1,
      });
      mockPrismaService.courseRegistration.findUnique.mockResolvedValue({
        registration_id: 99,
        student_id: 1,
      });
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue(null); // Closed

      await expect(service.dropCourse(1, 99)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if attempting to drop a compulsory course', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        degree_id: 2,
        academic_year: 2026,
        semester: 1,
      });
      const mockReg = {
        registration_id: 99,
        student_id: 1,
        course_id: 10,
        course: {
          degrees: [{ degree_id: 2, status: 'COMPULSORY' }],
          course_specializations: [],
        },
      };
      mockPrismaService.courseRegistration.findUnique.mockResolvedValue(mockReg);
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({
        period_id: 5,
        status: 'OPEN',
      });

      await expect(service.dropCourse(1, 99)).rejects.toThrow(BadRequestException);
    });

    it('should drop course successfully and log audit', async () => {
      mockPrismaService.student.findUnique.mockResolvedValue({
        student_id: 1,
        degree_id: 2,
        academic_year: 2026,
        semester: 1,
      });
      const mockReg = {
        registration_id: 99,
        student_id: 1,
        course_id: 10,
        course: {
          degrees: [{ degree_id: 2, status: 'OPTIONAL' }],
          course_specializations: [],
        },
      };
      mockPrismaService.courseRegistration.findUnique.mockResolvedValue(mockReg);
      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({
        period_id: 5,
        status: 'OPEN',
      });
      mockPrismaService.courseRegistration.delete.mockResolvedValue(mockReg);

      const result = await service.dropCourse(1, 99);

      expect(result.registration_id).toBe(99);
      expect(prisma.courseRegistration.delete).toHaveBeenCalledWith({
        where: { registration_id: 99 },
      });
      expect(audit.logAction).toHaveBeenCalledWith(
        1,
        'REGISTRATION_DROP',
        'course_registrations',
        '99',
        expect.any(Object),
        null,
      );
    });
  });
});
