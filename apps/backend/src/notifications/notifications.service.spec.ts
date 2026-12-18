import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { EmailTemplatesService } from './email-templates.service';
import { emailCatalog, EmailId } from './email-catalog';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: PrismaService;

  const mockPrismaService = {
    student: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        {
          provide: EmailTemplatesService,
          useValue: { content: (id: EmailId) => emailCatalog[id].defaults },
        },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('sendResultsPublishedNotifications', () => {
    it('should find students and log simulated emails', async () => {
      const mockStudents = [
        {
          student_id: 1,
          batch: '25/26',
          user: {
            email: 'test@example.com',
            full_name: 'Test Student',
          },
        },
      ];
      mockPrismaService.student.findMany.mockResolvedValue(mockStudents);

      const loggerSpy = jest.spyOn(service['logger'], 'log');

      await service.sendResultsPublishedNotifications('25/26', '1.1');

      expect(prisma.student.findMany).toHaveBeenCalledWith({
        where: { batch: '25/26' },
        include: { user: true },
      });

      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('Sending results notifications to 1 students'),
      );
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringMatching(/^\[SIMULATED EMAIL\] Results published .*test@example\.com$/),
      );
    });
  });

  describe('sendRegistrationOpenedNotifications', () => {
    it('should find students by batch and log simulated emails', async () => {
      const mockStudents = [
        {
          student_id: 2,
          batch: '25/26',
          user: {
            email: 'student2@example.com',
            full_name: 'Student Two',
          },
        },
      ];
      mockPrismaService.student.findMany.mockResolvedValue(mockStudents);

      const loggerSpy = jest.spyOn(service['logger'], 'log');
      const endDate = new Date('2026-12-31');

      await service.sendRegistrationOpenedNotifications('25/26', '1.2', endDate);

      expect(prisma.student.findMany).toHaveBeenCalledWith({
        where: { batch: '25/26' },
        include: { user: true },
      });

      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('Sending registration notifications to 1 students'),
      );
      expect(loggerSpy).toHaveBeenCalledWith(
        expect.stringMatching(
          /^\[SIMULATED EMAIL\] Registration window open .*student2@example\.com$/,
        ),
      );
    });
  });
});
