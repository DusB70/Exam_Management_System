import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoClient } from '@getbrevo/brevo';

import { EmailContent } from '@ems/shared';
import { EmailTemplatesService } from './email-templates.service';
import { emailCatalog, EmailId, EmailValues } from './email-catalog';
import { renderEmail } from './email-renderer';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private client: BrevoClient | null = null;
  private readonly senderEmail: string;
  private readonly senderName: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly templates: EmailTemplatesService,
  ) {
    const apiKey = this.configService.get<string>('BREVO_API_KEY');
    this.senderEmail = this.configService.get<string>('BREVO_SENDER_EMAIL') || '';
    this.senderName = this.configService.get<string>('BREVO_SENDER_NAME') || 'Academic Affairs';

    if (apiKey) {
      this.client = new BrevoClient({ apiKey });
      this.logger.log('Brevo email service initialized successfully.');
    } else {
      this.logger.warn('BREVO_API_KEY is not set. Emails will be simulated in logs only.');
    }
  }

  private async send(
    id: EmailId,
    email: string,
    recipientName: string,
    fields: EmailValues,
    content?: EmailContent,
  ) {
    try {
      const template = content ?? (await this.templates.content(id));
      const message = renderEmail(template, emailCatalog[id], {
        ...fields,
        recipientName,
        year: String(new Date().getFullYear()),
      });
      if (!this.client) {
        this.logger.log(`[SIMULATED EMAIL] ${emailCatalog[id].name} → ${email}`);
        return;
      }
      await this.client.transactionalEmails.sendTransacEmail({
        ...message,
        sender: { name: this.senderName, email: this.senderEmail },
        to: [{ email, name: recipientName }],
      });
    } catch (error) {
      // Provider errors can contain the submitted message, including one-time credentials.
      this.logger.error(
        `Failed to send ${id} email (${error instanceof Error ? error.name : 'delivery error'}).`,
      );
    }
  }

  sendWelcomeEmail(email: string, name: string, temporaryPassword: string) {
    return this.send('welcome', email, name, { recipientEmail: email, temporaryPassword });
  }

  sendPasswordRecoveryEmail(email: string, name: string, resetLink: string) {
    return this.send('recovery', email, name, { resetLink });
  }

  private async notifyStudents(
    id: 'results' | 'registration',
    academicYear: number | string,
    semester: string,
    deadline?: string,
  ) {
    try {
      const [students, content] = await Promise.all([
        this.prisma.student.findMany({
          where: { batch: String(academicYear) },
          include: { user: true },
        }),
        this.templates.content(id),
      ]);
      this.logger.log(`Sending ${id} notifications to ${students.length} students.`);
      for (const { user } of students) {
        if (user)
          await this.send(
            id,
            user.email,
            user.full_name,
            { academicYear: String(academicYear), semester, deadline },
            content,
          );
      }
    } catch (error) {
      this.logger.error(
        `Failed to prepare ${id} notifications (${error instanceof Error ? error.name : 'lookup error'}).`,
      );
    }
  }

  sendResultsPublishedNotifications(academicYear: number | string, semester: string) {
    return this.notifyStudents('results', academicYear, semester);
  }

  sendRegistrationOpenedNotifications(
    academicYear: number | string,
    semester: string,
    endDate: Date,
  ) {
    const deadline = endDate.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Asia/Colombo',
    });
    return this.notifyStudents('registration', academicYear, semester, deadline);
  }

  sendFirstMarkerExamHeldNotification(
    email: string,
    name: string,
    courseCode: string,
    courseName: string,
    options?: { isSameAsInCharge?: boolean; inChargeName?: string; isExternal?: boolean },
  ) {
    const id =
      options?.isSameAsInCharge === false || options?.isExternal
        ? 'first-marker-dispatch'
        : 'first-marker-collection';
    return this.send(id, email, name, {
      courseCode,
      courseName,
      inChargeName: options?.inChargeName || 'the Course In-Charge',
    });
  }

  sendInChargeExamHeldNotification(
    email: string,
    name: string,
    courseCode: string,
    courseName: string,
    firstMarkerName?: string,
  ) {
    return this.send(
      firstMarkerName ? 'in-charge-assigned' : 'in-charge-coordination',
      email,
      name,
      { courseCode, courseName, firstMarkerName },
    );
  }

  sendSecondMarkerMagicLinkNotification(
    email: string,
    name: string,
    courseCode: string,
    courseName: string,
    markingLink: string,
    markerType = 'INTERNAL',
  ) {
    return this.send(
      markerType === 'EXTERNAL' ? 'second-marker-external' : 'second-marker-internal',
      email,
      name,
      { courseCode, courseName, markingLink },
    );
  }

  sendFirstMarkerSecondMarkingDoneNotification(
    email: string,
    name: string,
    courseCode: string,
    courseName: string,
  ) {
    return this.send('marking-complete', email, name, { courseCode, courseName });
  }
}
