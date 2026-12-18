import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EmailTemplatesService } from './email-templates.service';
import { emailCatalog, sampleFields } from './email-catalog';
import { renderEmail, validateContent } from './email-renderer';
import { NotificationsService } from './notifications.service';
import { ConfigService } from '@nestjs/config';

describe('email templates', () => {
  const row = {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
  };
  const prisma = { emailTemplate: row } as unknown as PrismaService;
  const templates = new EmailTemplatesService(prisma);
  const definition = emailCatalog.recovery;

  it.each(Object.entries(emailCatalog))('previews the complete %s default', (id, entry) => {
    const preview = templates.preview(id, entry.defaults);
    expect(preview.htmlContent).toContain(sampleFields.recipientName);
    expect(preview.subject + preview.htmlContent).not.toContain('{{');
  });

  it('escapes recipient values and preserves the full action-link destination', () => {
    const { htmlContent } = renderEmail(definition.defaults, definition, {
      recipientName: 'Alex & <Morgan>',
      resetLink: 'https://example.com/reset?a=1&b=2',
    });
    expect(htmlContent).toContain('Alex &amp; &lt;Morgan&gt;');
    expect(htmlContent).toContain('href="https://example.com/reset?a=1&amp;b=2"');
  });

  it('checks the required link, field names, confidential subjects and URL interpolation', () => {
    for (const body of [
      '<p>{{resetLink}}</p>',
      '<a href="https://example.com/{{resetLink}}">Reset</a>',
      definition.defaults.body + '<p>{{unknown}}</p>',
    ]) {
      expect(() => validateContent({ ...definition.defaults, body }, definition)).toThrow();
    }
    expect(() =>
      validateContent({ ...definition.defaults, subject: '{{resetLink}}' }, definition),
    ).toThrow();
  });

  it('passes the saved subject, body and appearance to the mail provider', async () => {
    const content = {
      ...definition.defaults,
      subject: 'For {{recipientName}}',
      body: '<p>Choose a password <a href="{{resetLink}}">here</a>.</p>',
      appearance: { ...definition.defaults.appearance, accent: '#112244' },
    };
    row.findUnique.mockResolvedValue({ content, revision: 2 });
    const mail = new NotificationsService(
      prisma,
      { get: () => undefined } as unknown as ConfigService,
      templates,
    );
    const send = jest.fn().mockResolvedValue({});
    Object.assign(mail, { client: { transactionalEmails: { sendTransacEmail: send } } });
    await mail.sendPasswordRecoveryEmail('alex@example.com', 'Alex', sampleFields.resetLink);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'For Alex',
        htmlContent: expect.stringContaining('Choose a password'),
      }),
    );
    expect(send.mock.calls[0][0].htmlContent).toContain('#112244');
    expect(send.mock.calls[0][0].htmlContent).toContain(sampleFields.resetLink);
  });

  it('rejects edits based on an older revision', async () => {
    row.updateMany.mockResolvedValue({ count: 0 });
    await expect(templates.save('recovery', 2, definition.defaults)).rejects.toThrow(
      ConflictException,
    );
    expect(row.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'recovery', revision: 2 } }),
    );
  });
});
