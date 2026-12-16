import { Module } from '@nestjs/common';
import { MarksService } from './marks.service';
import { MarksController } from './marks.controller';
import { MarksPdfService } from './marks.pdf.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { ResultsUpdatesModule } from '../results/results-updates.module';

@Module({
  imports: [NotificationsModule, ResultsUpdatesModule],
  controllers: [MarksController],
  providers: [MarksService, MarksPdfService],
  exports: [MarksService, MarksPdfService],
})
export class MarksModule {}
