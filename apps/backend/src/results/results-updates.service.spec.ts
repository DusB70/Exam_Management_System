import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ResultsUpdatesService } from './results-updates.service';

describe('ResultsUpdatesService', () => {
  it('only delivers a CA update to students in the affected list', async () => {
    const module = await Test.createTestingModule({
      providers: [
        ResultsUpdatesService,
        {
          provide: PrismaService,
          useValue: {
            student: {
              findUnique: jest
                .fn()
                .mockResolvedValueOnce({ student_id: 1 })
                .mockResolvedValueOnce({ student_id: 2 }),
            },
          },
        },
      ],
    }).compile();
    const service = module.get(ResultsUpdatesService);
    const receive = jest.fn();
    const receiveOther = jest.fn();
    const student = (await service.watchStudentReport(10)).subscribe(receive);
    const otherStudent = (await service.watchStudentReport(20)).subscribe(receiveOther);

    try {
      service.notifyCaUpdated([1]);

      expect(receive).toHaveBeenCalledWith({ type: 'ca-updated', data: 'updated' });
      expect(receiveOther).not.toHaveBeenCalled();
    } finally {
      student.unsubscribe();
      otherStudent.unsubscribe();
      await module.close();
    }
  });
});
