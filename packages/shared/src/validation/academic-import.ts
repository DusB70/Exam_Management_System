import { z } from 'zod';

export const ACADEMIC_IMPORT_HEADERS = ['gpastatus', 'isgpa', 'universityemail', 'enrollmentdate'];

const universityEmailSchema = z.string().email();

export function parseGpaStatus(value: string): 'GPA' | 'Non-GPA' | undefined {
  const key = value.toLowerCase().replace(/[\s_-]/g, '');
  if (['', 'gpa', 'true'].includes(key)) return 'GPA';
  if (['nongpa', 'false'].includes(key)) return 'Non-GPA';
}

export function parseEnrollmentDate(value: string): string | undefined {
  // Excel's default date system includes a fictitious leap day at serial 60.
  if (/^\d{1,7}$/.test(value)) {
    const serial = Number(value);
    if (serial < 1 || serial === 60 || serial > 2958465) return;
    const epoch = Date.UTC(1899, 11, serial < 60 ? 31 : 30);
    return new Date(epoch + serial * 86_400_000).toISOString().slice(0, 10);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const date = new Date(value);
  if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) {
    return value;
  }
}

export function getStudentImportProfileErrors(
  universityEmail: string,
  rawEnrollmentDate: string,
  enrollmentDate?: string,
): string[] {
  const errors: string[] = [];
  if (universityEmail && !universityEmailSchema.safeParse(universityEmail).success) {
    errors.push('University Email must be a valid email address.');
  }
  if (rawEnrollmentDate && !enrollmentDate) {
    errors.push('Enrollment Date must be an Excel date or use YYYY-MM-DD.');
  }
  return errors;
}
