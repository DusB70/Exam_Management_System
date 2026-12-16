import { Module } from '@nestjs/common';
import { ResultsUpdatesService } from './results-updates.service';

@Module({
  providers: [ResultsUpdatesService],
  exports: [ResultsUpdatesService],
})
export class ResultsUpdatesModule {}
