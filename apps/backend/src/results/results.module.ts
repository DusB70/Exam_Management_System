import { Module } from '@nestjs/common';
import { ResultsService } from './results.service';
import { ResultsController } from './results.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { ResultsUpdatesModule } from './results-updates.module';

@Module({
  imports: [NotificationsModule, ResultsUpdatesModule],
  controllers: [ResultsController],
  providers: [ResultsService],
  exports: [ResultsService],
})
export class ResultsModule {}
