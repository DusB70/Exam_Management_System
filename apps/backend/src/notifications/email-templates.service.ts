import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EmailContent, EmailTemplate } from '@ems/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { emailCatalog, EmailId } from './email-catalog';
import { renderEmail, validateContent } from './email-renderer';

@Injectable()
export class EmailTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  private definition(id: string) {
    if (!Object.hasOwn(emailCatalog, id)) throw new NotFoundException('Email type not found.');
    return emailCatalog[id as EmailId];
  }

  async list(): Promise<EmailTemplate[]> {
    const rows = await this.prisma.emailTemplate.findMany();
    return Object.entries(emailCatalog).map(([id, definition]) => {
      const row = rows.find((item) => item.id === id);
      return {
        id,
        ...definition,
        revision: row?.revision ?? 0,
        content: row ? validateContent(row.content, definition) : definition.defaults,
      };
    });
  }

  async content(id: EmailId): Promise<EmailContent> {
    const row = await this.prisma.emailTemplate.findUnique({ where: { id } });
    return row ? validateContent(row.content, emailCatalog[id]) : emailCatalog[id].defaults;
  }

  preview(id: string, input: unknown) {
    const definition = this.definition(id);
    return renderEmail(validateContent(input, definition), definition);
  }

  async save(id: string, revision: number, input: unknown) {
    const content = validateContent(input, this.definition(id));
    const conflict = () =>
      new ConflictException(
        'Another editor saved this template. Reload the latest version before saving.',
      );
    if (revision === 0) {
      try {
        await this.prisma.emailTemplate.create({ data: { id, content } });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
          throw conflict();
        throw error;
      }
    } else {
      const result = await this.prisma.emailTemplate.updateMany({
        where: { id, revision },
        data: { content, revision: { increment: 1 } },
      });
      if (!result.count) throw conflict();
    }
    return { content, revision: revision + 1 };
  }
}
