import { Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { PrismaModule } from '../prisma/prisma.module';
import { EmailTemplatesService } from './email-templates.service';
import { EmailTemplatesController } from './email-templates.controller';

@Module({
  imports: [PrismaModule],
  controllers: [EmailTemplatesController],
  providers: [NotificationsService, EmailTemplatesService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
