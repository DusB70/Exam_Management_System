import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { RequestsService } from './requests.service';

describe('Medical submissions', () => {
  const prisma = {
    student: { findUnique: jest.fn().mockResolvedValue({ student_id: 4, batch: '25/26' }) },
    examTimetable: { findMany: jest.fn() },
    medicalSubmission: {
      findMany: jest.fn(),
      create: jest.fn().mockImplementation(async ({ data }) => data),
    },
    $transaction: jest.fn((callback) => callback(prisma)),
  };
  const makeExam = (id: number, name: string, semester: string) => ({
    timetable_id: id,
    exam_name: name,
    course_id: id + 10,
    exam_date: new Date('2026-12-11T00:00:00.000Z'),
    course: {
      semester,
      course_code: `CS${id}`,
      course_name: `Course ${id}`,
      registrations: [
        { attempt_number: 1, registration_date: new Date('2026-11-01T00:00:00.000Z') },
      ],
    },
  });
  let service: RequestsService;

  beforeEach(async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-15T00:00:00.000Z'));
    const module = await Test.createTestingModule({
      providers: [RequestsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(RequestsService);
    jest.spyOn(service, 'saveFile').mockResolvedValue('certificate.pdf');
    jest
      .spyOn(
        service as unknown as { removeUploadedFile: (name?: string) => Promise<void> },
        'removeUploadedFile',
      )
      .mockResolvedValue(undefined);
    prisma.medicalSubmission.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('uses only the student’s published timetable and derives dates and exam names on submission', async () => {
    prisma.examTimetable.findMany.mockResolvedValue([
      makeExam(1, 'December Main Examination', '1.1'),
      makeExam(2, 'December Supplementary Examination', '1.2'),
    ]);

    const submissions = await service.createMedicalSubmission(9, [1, 2], {} as Express.Multer.File);

    expect(prisma.examTimetable.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          batch: '25/26',
          is_published: true,
          timetable_id: { in: [1, 2] },
          course: { registrations: { some: { student_id: 4 } } },
        }),
      }),
    );
    expect(submissions).toMatchObject([
      {
        exam_name: 'December Main Examination',
        subjects: [{ date: '2026-12-11', semester: '1.1', course_code: 'CS1', title: 'Course 1' }],
      },
      {
        exam_name: 'December Supplementary Examination',
        subjects: [{ date: '2026-12-11', semester: '1.2', course_code: 'CS2', title: 'Course 2' }],
      },
    ]);
    expect(service.saveFile).toHaveBeenCalledTimes(1);
  });

  it('rejects an unavailable timetable ID before saving the attachment', async () => {
    prisma.examTimetable.findMany.mockResolvedValue([
      makeExam(1, 'December Main Examination', '1.1'),
    ]);

    await expect(
      service.createMedicalSubmission(9, [1, 999], {} as Express.Multer.File),
    ).rejects.toThrow('published timetable');
    expect(service.saveFile).not.toHaveBeenCalled();
    expect(prisma.medicalSubmission.create).not.toHaveBeenCalled();
  });

  it('keeps expired and submitted subjects visible alongside those within 14 calendar days', async () => {
    prisma.examTimetable.findMany.mockResolvedValue([
      { ...makeExam(1, 'December Examination', '1.1'), exam_date: new Date('2026-12-01') },
      { ...makeExam(2, 'December Examination', '1.1'), exam_date: new Date('2026-11-30') },
      { ...makeExam(3, 'November Examination', '1.1'), exam_date: new Date('2026-11-25') },
      { ...makeExam(4, 'December Examination', '1.1'), exam_date: new Date('2026-12-16') },
    ]);
    prisma.medicalSubmission.findMany.mockResolvedValue([{ subjects: [{ course_code: ' cs3 ' }] }]);

    const options = await service.getMedicalOptions(9);

    expect(options.map(({ timetable_id, status }) => [timetable_id, status])).toEqual([
      [1, 'AVAILABLE'],
      [2, 'EXPIRED'],
      [3, 'SUBMITTED'],
      [4, 'UPCOMING'],
    ]);
    expect(options.map(({ deadline }) => deadline)).toEqual([
      { date: '2026-12-15', days_remaining: 0 },
      null,
      null,
      null,
    ]);
    expect(prisma.examTimetable.findMany.mock.calls[0][0].where).not.toHaveProperty('exam_date');
  });

  it('reports the last submission date and days remaining for an open subject', async () => {
    prisma.examTimetable.findMany.mockResolvedValue([makeExam(1, 'December Examination', '1.1')]);

    await expect(service.getMedicalOptions(9)).resolves.toMatchObject([
      { status: 'AVAILABLE', deadline: { date: '2026-12-25', days_remaining: 10 } },
    ]);
  });

  it('rejects a second medical for the same subject even from a different exam', async () => {
    prisma.examTimetable.findMany.mockResolvedValue([
      makeExam(2, 'Supplementary Examination', '1.1'),
    ]);
    prisma.medicalSubmission.findMany.mockResolvedValue([
      { subjects: [{ course_id: 12, timetable_id: 1 }] },
    ]);

    await expect(
      service.createMedicalSubmission(9, [2], {} as Express.Multer.File),
    ).rejects.toThrow('already been submitted for CS2');
    expect(service.saveFile).not.toHaveBeenCalled();
  });

  it('rejects a closed deadline even when submitted directly to the API', async () => {
    prisma.examTimetable.findMany.mockResolvedValue([
      { ...makeExam(2, 'November Examination', '1.1'), exam_date: new Date('2026-11-30') },
    ]);
    await expect(
      service.createMedicalSubmission(9, [2], {} as Express.Multer.File),
    ).rejects.toThrow('14-day deadline has passed');
    expect(service.saveFile).not.toHaveBeenCalled();
  });

  it('rechecks for duplicates inside the transaction after processing the attachment', async () => {
    prisma.examTimetable.findMany.mockResolvedValue([makeExam(1, 'December Examination', '1.1')]);
    prisma.medicalSubmission.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ subjects: [{ course_id: 11 }] }]);

    await expect(
      service.createMedicalSubmission(9, [1], {} as Express.Multer.File),
    ).rejects.toThrow('already been submitted');
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(prisma.medicalSubmission.create).not.toHaveBeenCalled();
  });
});
