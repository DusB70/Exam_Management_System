import { Test, TestingModule } from '@nestjs/testing';
import { ImportsService } from './imports.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { XlsxParserService } from './xlsx-parser.service';
import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';

describe('ImportsService', () => {
  let service: ImportsService;
  let prisma: PrismaService;

  const mockPrismaService = {
    department: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    user: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
    },
    student: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
    },
    exam: {
      findUnique: jest.fn(),
    },
    examMark: {
      count: jest.fn(),
      upsert: jest.fn(),
    },
    course: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    courseDegree: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    courseSpecialization: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    degree: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    specialization: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    lecturer: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    courseLecturer: {
      findUnique: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    auditLog: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    courseRegistration: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((cb) => cb(mockPrismaService)),
  };

  const mockAuditService = {
    logAction: jest.fn().mockResolvedValue(true),
  };

  const mockXlsxParserService = {
    parseBuffer: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportsService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: XlsxParserService, useValue: mockXlsxParserService },
      ],
    }).compile();

    service = module.get<ImportsService>(ImportsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('importStudents', () => {
    const studentRow = {
      fullName: 'Alice Example',
      nameWithInitials: 'A. Example',
      email: 'alice@example.com',
      nicNo: '200000000001',
      dateOfBirth: '2000-01-01',
      phoneNumber: '0770000000',
      address: 'Test Address',
      indexNumber: 'INDEX001',
      registrationNumber: 'REG001',
      enrolledDegree: 'CS',
      enrollmentYear: '25/26',
      'Enrollment Date': 44805,
      'University Email': 'alice@university.example',
    };

    it('should throw BadRequestException if parsed rows are empty', async () => {
      mockXlsxParserService.parseBuffer.mockReturnValue([]);

      await expect(service.importStudents(Buffer.from(''), 99)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should reject a row if the enrolled degree is not found', async () => {
      mockXlsxParserService.parseBuffer.mockReturnValue([
        { ...studentRow, enrolledDegree: 'UNKNOWN' },
      ]);
      mockPrismaService.degree.findFirst.mockResolvedValue(null);

      await expect(service.importStudents(Buffer.from(''), 99)).rejects.toThrow(
        'Enrolled degree "UNKNOWN" not found.',
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it.each([
      ['Enrollment Date', 'Enrollment Date is required.'],
      ['University Email', 'University Email is required.'],
    ])('rejects a student with an empty %s', async (field, message) => {
      mockXlsxParserService.parseBuffer.mockReturnValue([{ ...studentRow, [field]: '' }]);

      await expect(service.importStudents(Buffer.from(''), 99)).rejects.toThrow(message);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('should import a student with an enrolled degree and write an audit log', async () => {
      mockXlsxParserService.parseBuffer.mockReturnValue([studentRow]);
      mockPrismaService.degree.findFirst.mockResolvedValue({ degree_id: 2 });
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      mockPrismaService.student.findUnique.mockResolvedValue(null);
      mockPrismaService.user.create.mockResolvedValue({ user_id: 10 });
      mockPrismaService.student.create.mockResolvedValue({ student_id: 5 });

      const result = await service.importStudents(Buffer.from(''), 99);

      expect(result.success).toBe(true);
      expect(result.count).toBe(1);
      expect(prisma.user.create).toHaveBeenCalled();
      expect(prisma.student.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          user_id: 10,
          degree_id: 2,
          batch: '25/26',
          university_email: 'alice@university.example',
          enrollment_date: new Date('2022-09-01'),
        }),
      });
      expect(mockAuditService.logAction).toHaveBeenCalledWith(
        99,
        'USER_CREATE',
        'users',
        '10',
        null,
        {
          user: { user_id: 10 },
          student: { student_id: 5 },
        },
      );
    });
  });

  describe('importMarks', () => {
    it('should throw BadRequestException if marks sheet has score exceeding max total marks', async () => {
      mockPrismaService.exam.findUnique.mockResolvedValue({
        exam_id: 1,
        course_id: 10,
        total_marks: 30,
      });
      mockPrismaService.examMark.count.mockResolvedValue(0);
      mockXlsxParserService.parseBuffer.mockReturnValue([
        {
          registrationNumber: 'REG001',
          marksObtained: 35, // 35 exceeds 30
        },
      ]);

      await expect(service.importMarks(1, Buffer.from(''), 99, false)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException if student is not registered for the course', async () => {
      mockPrismaService.exam.findUnique.mockResolvedValue({
        exam_id: 1,
        course_id: 10,
        total_marks: 30,
      });
      mockPrismaService.examMark.count.mockResolvedValue(0);
      mockXlsxParserService.parseBuffer.mockReturnValue([
        {
          registrationNumber: 'REG001',
          marksObtained: 25,
        },
      ]);
      mockPrismaService.student.findUnique.mockResolvedValue({ student_id: 5 });
      mockPrismaService.courseRegistration.findUnique.mockResolvedValue(null); // Not registered

      await expect(service.importMarks(1, Buffer.from(''), 99, false)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('importCourses', () => {
    it('should throw BadRequestException if parsed rows are empty', async () => {
      mockXlsxParserService.parseBuffer.mockReturnValue([]);

      await expect(service.importCourses(Buffer.from(''), 99)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if required field is missing', async () => {
      mockXlsxParserService.parseBuffer.mockReturnValue([
        {
          courseCode: 'CS101',
          courseName: '', // Missing name
          creditValue: 3,
          semester: '1.1',
        },
      ]);

      await expect(service.importCourses(Buffer.from(''), 99)).rejects.toThrow(BadRequestException);
    });

    it('should import courses in bulk with createMany and extended transaction timeout', async () => {
      mockXlsxParserService.parseBuffer.mockReturnValue([
        {
          courseCode: 'ITT2101',
          courseName: 'Cloud Computing',
          creditValue: 3,
          semester: '2.1',
          department: 'ITT',
          degree: 'BICT(O)',
          status: 'O',
        },
        {
          courseCode: 'EET2101',
          courseName: 'Power Electronics',
          'GPA Status': 'Non-GPA',
          creditValue: 3,
          semester: '2.1',
          department: 'EET',
          degree: 'BET',
          specialization: 'EET(C)',
        },
      ]);
      mockPrismaService.course.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
        { course_id: 101, course_code: 'ITT2101', course_name: 'Cloud Computing' },
        { course_id: 102, course_code: 'EET2101', course_name: 'Power Electronics' },
      ]);
      mockPrismaService.degree.findMany.mockResolvedValue([
        { degree_id: 3, degree_code: 'BICT', degree_name: 'BICT', department_id: 3 },
        { degree_id: 2, degree_code: 'BET', degree_name: 'BET', department_id: 8 },
      ]);
      mockPrismaService.department.findMany.mockResolvedValue([
        { department_id: 3, department_code: 'ITT', department_name: 'ICT' },
        { department_id: 8, department_code: 'EET', department_name: 'EET' },
      ]);
      mockPrismaService.specialization.findMany.mockResolvedValue([
        {
          specialization_id: 14,
          specialization_code: 'EET',
          specialization_name: 'Electrical and Electronic Technology',
          degree_id: 2,
        },
      ]);

      const result = await service.importCourses(Buffer.from(''), 99);

      expect(result.success).toBe(true);
      expect(result.count).toBe(2);
      expect(mockPrismaService.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        maxWait: 15000,
        timeout: 120000,
      });
      expect(mockPrismaService.course.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({ course_code: 'ITT2101', is_gpa: true }),
          expect.objectContaining({ course_code: 'EET2101', is_gpa: false }),
        ],
      });
      expect(mockPrismaService.courseDegree.createMany).toHaveBeenCalledWith({
        data: [
          { course_id: 101, degree_id: 3, status: 'OPTIONAL' },
          { course_id: 102, degree_id: 2, status: 'COMPULSORY' },
        ],
      });
      expect(mockPrismaService.courseSpecialization.createMany).toHaveBeenCalledWith({
        data: [{ course_id: 102, specialization_id: 14, status: 'COMPULSORY' }],
      });
      expect(mockPrismaService.auditLog.createMany).toHaveBeenCalledTimes(1);
    });

    it('should reject course codes exceeding 20 characters', async () => {
      mockXlsxParserService.parseBuffer.mockReturnValue([
        {
          courseCode: 'VERYLONGCOURSECODE12345',
          courseName: 'Too Long Code',
          creditValue: 3,
          semester: '1.1',
          department: 'ITT',
          degree: 'BICT',
        },
      ]);
      mockPrismaService.course.findMany.mockResolvedValueOnce([]);
      mockPrismaService.degree.findMany.mockResolvedValue([
        { degree_id: 3, degree_code: 'BICT', degree_name: 'BICT', department_id: 3 },
      ]);
      mockPrismaService.department.findMany.mockResolvedValue([
        { department_id: 3, department_code: 'ITT', department_name: 'ICT' },
      ]);

      await expect(service.importCourses(Buffer.from(''), 99)).rejects.toThrow(BadRequestException);
    });
  });

  describe('validateCoursesImport', () => {
    const makeXlsxBuffer = (rows: any[]) => {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    };

    it('should detect missing headers, invalid credits/semester, and existing course codes', async () => {
      mockPrismaService.course.findMany.mockResolvedValue([{ course_code: 'ICT1101' }]);
      mockPrismaService.degree.findMany.mockResolvedValue([
        { degree_id: 1, degree_code: 'BICT', degree_name: 'BICT', department_id: 1 },
      ]);
      mockPrismaService.department.findMany.mockResolvedValue([
        { department_id: 1, department_code: 'ICT', department_name: 'ICT' },
      ]);

      const buf = makeXlsxBuffer([
        {
          courseCode: 'ICT1101',
          courseName: 'Intro',
          creditValue: 3,
          semester: '1.1',
          department: 'ICT',
          degree: 'BICT',
        },
        {
          courseCode: 'ICT1102',
          courseName: '',
          creditValue: 15,
          semester: '9.9',
          department: 'UNKNOWN_DEPT',
          degree: 'UNKNOWN_DEG',
        },
      ]);

      const res = await service.validateCoursesImport(buf);

      expect(res.hasHeaderErrors).toBe(false);
      expect(res.hasBlockingErrors).toBe(true);
      expect(res.totalRows).toBe(2);
      expect(res.validRowsCount).toBe(0);
      expect(res.invalidRowsCount).toBe(2);
      expect(res.rows[0].errors).toContain(
        'Course code "ICT1101" is already in use in the system.',
      );
      expect(res.rows[1].errors.length).toBeGreaterThanOrEqual(4);
    });

    it('should pass validation for clean course rows', async () => {
      mockPrismaService.course.findMany.mockResolvedValue([]);
      mockPrismaService.degree.findMany.mockResolvedValue([
        { degree_id: 1, degree_code: 'BICT', degree_name: 'BICT', department_id: 1 },
      ]);
      mockPrismaService.department.findMany.mockResolvedValue([
        { department_id: 1, department_code: 'ICT', department_name: 'ICT' },
      ]);

      const buf = makeXlsxBuffer([
        {
          courseCode: 'ICT2101',
          courseName: 'Algorithms',
          creditValue: 3,
          semester: '2.1',
          department: 'ICT',
          degree: 'BICT',
          status: 'COMPULSORY',
        },
      ]);

      const res = await service.validateCoursesImport(buf);

      expect(res.hasHeaderErrors).toBe(false);
      expect(res.hasBlockingErrors).toBe(false);
      expect(res.validRowsCount).toBe(1);
      expect(res.invalidRowsCount).toBe(0);
    });
  });

  describe('validateStudentsImport', () => {
    const makeXlsxBuffer = (rows: any[]) => {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    };

    it('should detect duplicate email/NIC/regNo/indexNo and missing degree', async () => {
      mockPrismaService.degree.findMany.mockResolvedValue([
        { degree_id: 1, degree_code: 'BICT', degree_name: 'BICT' },
      ]);
      mockPrismaService.user.findMany.mockResolvedValue([
        { email: 'dup@std.ems.edu', nic_no: '200115603421' },
      ]);
      mockPrismaService.student.findMany.mockResolvedValue([
        { registration_number: 'UWU/BICT/21/101', index_number: 'TG/2021/101' },
      ]);

      const buf = makeXlsxBuffer([
        {
          fullName: 'Alice',
          nameWithInitials: 'A. Perera',
          email: 'dup@std.ems.edu',
          'Enrollment Date': '2025-02-30',
          'University Email': 'invalid-email',
          nicNo: '200115603421',
          dateOfBirth: '2001-05-18',
          phoneNumber: '+94712345678',
          address: 'Kandy',
          indexNumber: 'TG/2021/101',
          registrationNumber: 'UWU/BICT/21/101',
          'enrolled degree': 'UNKNOWN',
        },
      ]);

      const res = await service.validateStudentsImport(buf);

      expect(res.hasHeaderErrors).toBe(false);
      expect(res.hasBlockingErrors).toBe(true);
      expect(res.invalidRowsCount).toBe(1);
      expect(res.rows[0].errors).toContain('Email "dup@std.ems.edu" is already in use.');
      expect(res.rows[0].errors).toContain('NIC "200115603421" is already in use.');
      expect(res.rows[0].errors).toContain(
        'Registration number "UWU/BICT/21/101" is already in use.',
      );
      expect(res.rows[0].errors).toContain('Index number "TG/2021/101" is already in use.');
      expect(res.rows[0].errors).toContain('Enrolled degree "UNKNOWN" not found in system.');
      expect(res.rows[0].errors).toContain(
        'Enter a valid Enrollment Date in DD/MM/YYYY format or use an Excel date.',
      );
      expect(res.rows[0].errors).toContain('University Email must be a valid email address.');
    });

    it('should pass validation for clean student rows', async () => {
      mockPrismaService.degree.findMany.mockResolvedValue([
        { degree_id: 1, degree_code: 'BICT', degree_name: 'BICT' },
      ]);
      mockPrismaService.user.findMany.mockResolvedValue([]);
      mockPrismaService.student.findMany.mockResolvedValue([]);

      const buf = makeXlsxBuffer([
        {
          fullName: 'Kavindu Perera',
          nameWithInitials: 'K. Perera',
          email: 'kavindu@std.ems.edu',
          enrollmentDate: '01/09/2022',
          universityEmail: 'student@university.example',
          nicNo: '200115603499',
          dateOfBirth: '2001-05-18',
          phoneNumber: '+94712345678',
          address: 'Kandy',
          indexNumber: 'TG/2021/199',
          registrationNumber: 'UWU/BICT/21/199',
          'enrollment year': '21/22',
          'enrolled degree': 'BICT',
        },
      ]);

      const res = await service.validateStudentsImport(buf);

      expect(res.hasHeaderErrors).toBe(false);
      expect(res.hasBlockingErrors).toBe(false);
      expect(res.validRowsCount).toBe(1);
      expect(res.invalidRowsCount).toBe(0);
    });
  });
});
