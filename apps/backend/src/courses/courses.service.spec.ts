import { Test, TestingModule } from '@nestjs/testing';
import { CoursesService } from './courses.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PeriodStatus, WindowType } from './dtos/registration-periods.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { DegreeCourseStatus } from './dtos/courses.dto';

describe('CoursesService', () => {
  let service: CoursesService;
  let prisma: PrismaService;
  let audit: AuditService;

  const mockNotificationsService = {
    sendResultsPublishedNotifications: jest.fn().mockResolvedValue(true),
    sendRegistrationOpenedNotifications: jest.fn().mockResolvedValue(true),
  };

  const mockPrismaService = {
    course: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    degree: {
      findUnique: jest.fn(),
    },
    exam: {
      create: jest.fn(),
    },
    department: {
      findUnique: jest.fn(),
    },
    lecturer: {
      findUnique: jest.fn(),
    },
    courseLecturer: {
      findUnique: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    registrationPeriod: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn((cb) => cb(mockPrismaService)),
  };

  const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CoursesService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: NotificationsService, useValue: mockNotificationsService },
      ],
    }).compile();

    service = module.get<CoursesService>(CoursesService);
    prisma = module.get<PrismaService>(PrismaService);
    audit = module.get<AuditService>(AuditService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('department head lecturer assignments', () => {
    it('rejects a lecturer who is not a head', async () => {
      mockPrismaService.lecturer.findUnique.mockResolvedValue({ is_head: false, department_id: 7 });
      await expect(service.checkAssignmentDepartment(10, 4)).rejects.toThrow('Department head');
      expect(mockPrismaService.course.findFirst).not.toHaveBeenCalled();
    });

    it('restricts a head to courses owned by their department', async () => {
      mockPrismaService.lecturer.findUnique.mockResolvedValue({ is_head: true, department_id: 7 });
      mockPrismaService.course.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ course_id: 4 });
      await expect(service.checkAssignmentDepartment(10, 3)).rejects.toThrow('in your department');
      await expect(service.checkAssignmentDepartment(10, 4)).resolves.toBeUndefined();
      expect(mockPrismaService.course.findFirst).toHaveBeenLastCalledWith({
        where: { course_id: 4, department_id: 7 },
        select: { course_id: true },
      });
    });
  });

  describe('createCourse', () => {
    it('should throw BadRequestException if course code is already in use', async () => {
      mockPrismaService.course.findUnique.mockResolvedValue({
        course_id: 1,
        course_code: 'CS-101',
      });
      mockPrismaService.department.findUnique.mockResolvedValue({
        department_id: 2,
      });

      const dto = {
        courseCode: 'CS-101',
        courseName: 'Intro to CS',
        creditValue: 3,
        departmentId: 2,
        degrees: [{ degreeId: 1, status: DegreeCourseStatus.COMPULSORY }],
        semester: '1.1',
      };

      await expect(service.create(dto, 99)).rejects.toThrow(BadRequestException);
      expect(prisma.course.findUnique).toHaveBeenCalledWith({ where: { course_code: 'CS-101' } });
    });

    it('should create course and log audit action', async () => {
      mockPrismaService.course.findUnique.mockResolvedValue(null);
      mockPrismaService.department.findUnique.mockResolvedValue({
        department_id: 2,
      });
      mockPrismaService.course.create.mockResolvedValue({
        course_id: 10,
        course_code: 'CS-101',
        course_name: 'Intro to CS',
        credit_value: 3,
      });
      mockPrismaService.exam.create.mockResolvedValue({ exam_id: 20 });

      const dto = {
        courseCode: 'CS-101',
        courseName: 'Intro to CS',
        creditValue: 3,
        departmentId: 2,
        degrees: [{ degreeId: 1, status: DegreeCourseStatus.COMPULSORY }],
        semester: '1.1',
      };

      const result = await service.create(dto, 99);
      expect(result.course_id).toBe(10);
      expect(prisma.course.create).toHaveBeenCalled();
      expect(prisma.exam.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ course_id: 10, exam_type: 'FINAL', total_marks: 100 }),
      });
      expect(prisma.course.update).toHaveBeenCalledWith({
        where: { course_id: 10 },
        data: { marks_config: { weights: { 20: 100 }, contributes: { 20: true } } },
      });
      expect(audit.logAction).toHaveBeenCalledWith(
        99,
        'COURSE_CREATE',
        'courses',
        '10',
        null,
        expect.any(Object),
      );
    });
  });

  describe('assignLecturer', () => {
    it('should throw NotFoundException if lecturer does not exist', async () => {
      mockPrismaService.course.findUnique.mockResolvedValue({ course_id: 1 });
      mockPrismaService.lecturer.findUnique.mockResolvedValue(null);

      await expect(service.assignLecturer(1, 2, 99)).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if lecturer is already assigned', async () => {
      mockPrismaService.course.findUnique.mockResolvedValue({ course_id: 1 });
      mockPrismaService.lecturer.findUnique.mockResolvedValue({ lecturer_id: 2 });
      mockPrismaService.courseLecturer.findUnique.mockResolvedValue({
        course_id: 1,
        lecturer_id: 2,
      });

      await expect(service.assignLecturer(1, 2, 99)).rejects.toThrow(BadRequestException);
    });

    it('should assign lecturer and log audit action', async () => {
      mockPrismaService.course.findUnique.mockResolvedValue({ course_id: 1 });
      mockPrismaService.lecturer.findUnique.mockResolvedValue({ lecturer_id: 2 });
      mockPrismaService.courseLecturer.findUnique.mockResolvedValue(null);
      mockPrismaService.courseLecturer.create.mockResolvedValue({ course_id: 1, lecturer_id: 2 });

      const result = await service.assignLecturer(1, 2, 99);
      expect(result).toEqual({ course_id: 1, lecturer_id: 2 });
      expect(prisma.courseLecturer.create).toHaveBeenCalled();
      expect(audit.logAction).toHaveBeenCalledWith(
        99,
        'COURSE_ASSIGN_LECTURER',
        'course_lecturers',
        '1_2',
        null,
        expect.any(Object),
      );
    });
  });

  describe('createPeriod', () => {
    it('opens a medical/repeat window alongside an existing semester window', async () => {
      mockPrismaService.registrationPeriod.findFirst.mockImplementation(async ({ where }) =>
        where.window_type === WindowType.SEMESTER_REGISTRATION ? { period_id: 1 } : null,
      );
      mockPrismaService.registrationPeriod.create.mockResolvedValue({
        period_id: 2,
        status: PeriodStatus.OPEN,
      });

      await service.createPeriod(
        {
          academicYear: 2026,
          semester: '1.1',
          windowType: WindowType.MEDICAL_REPEAT_REGISTRATION,
          startDate: '2026-05-01T00:00:00.000Z',
          endDate: '2026-06-01T00:00:00.000Z',
          status: PeriodStatus.OPEN,
        },
        99,
      );

      expect(prisma.registrationPeriod.findFirst).toHaveBeenCalledWith({
        where: {
          academic_year: 2026,
          semester: '1.1',
          window_type: WindowType.MEDICAL_REPEAT_REGISTRATION,
          status: PeriodStatus.OPEN,
        },
      });
      expect(prisma.registrationPeriod.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ window_type: WindowType.MEDICAL_REPEAT_REGISTRATION }),
      });
    });
    it('should throw BadRequestException if start date is after or equal to end date', async () => {
      const dto = {
        academicYear: 2026,
        semester: '1.1',
        startDate: '2026-06-01T00:00:00.000Z',
        endDate: '2026-05-01T00:00:00.000Z',
        status: PeriodStatus.OPEN,
      };

      await expect(service.createPeriod(dto, 99)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if a registration window is already OPEN for the same semester/year', async () => {
      const dto = {
        academicYear: 2026,
        semester: '1.1',
        startDate: '2026-05-01T00:00:00.000Z',
        endDate: '2026-06-01T00:00:00.000Z',
        status: PeriodStatus.OPEN,
      };

      mockPrismaService.registrationPeriod.findFirst.mockResolvedValue({
        period_id: 1,
        status: PeriodStatus.OPEN,
      });

      await expect(service.createPeriod(dto, 99)).rejects.toThrow(BadRequestException);
    });
  });
});
