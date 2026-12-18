import { z } from 'zod';

export const emailFonts = ['Arial', 'Georgia', 'Verdana', 'Tahoma', 'Courier New'] as const;
const color = z.string().regex(/^#[a-f0-9]{6}$/i, 'Choose a six-digit hex color.');
export const emailAppearanceSchema = z
  .object({
    background: color,
    surface: color,
    text: color,
    accent: color,
    font: z.enum(emailFonts),
    width: z.number().int().min(320).max(900),
    padding: z.number().int().min(0).max(64),
  })
  .strict();

export const emailContentSchema = z
  .object({
    subject: z
      .string()
      .trim()
      .min(1, 'Enter a subject.')
      .max(250)
      .regex(/^[^\r\n]+$/, 'Use one line for the subject.'),
    body: z.string().min(1, 'Enter an email body.').max(60000),
    appearance: emailAppearanceSchema,
  })
  .strict();

export type EmailContent = z.infer<typeof emailContentSchema>;
export interface EmailTemplate {
  id: string;
  name: string;
  group: string;
  description: string;
  fields: string[];
  requiredFields: string[];
  revision: number;
  content: EmailContent;
  defaults: EmailContent;
}
