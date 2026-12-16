import { Injectable, MessageEvent, NotFoundException } from '@nestjs/common';
import { filter, interval, map, merge, Observable, Subject, takeUntil, timer } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ResultsUpdatesService {
  private readonly caUpdates = new Subject<ReadonlySet<number>>();

  constructor(private readonly prisma: PrismaService) {}

  notifyCaUpdated(studentIds: number[]) {
    if (studentIds.length > 0) this.caUpdates.next(new Set(studentIds));
  }

  async watchStudentReport(userId: number): Promise<Observable<MessageEvent>> {
    const student = await this.prisma.student.findUnique({
      where: { user_id: userId },
      select: { student_id: true },
    });
    if (!student) throw new NotFoundException('Student profile not found.');

    return merge(
      this.caUpdates.pipe(
        filter((studentIds) => studentIds.has(student.student_id)),
        map(() => ({ type: 'ca-updated', data: 'updated' })),
      ),
      interval(25_000).pipe(map(() => ({ type: 'heartbeat', data: 'connected' }))),
    ).pipe(takeUntil(timer(5 * 60_000)));
  }
}
