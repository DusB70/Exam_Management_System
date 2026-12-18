import { EmailContent } from '@ems/shared';

export const sampleFields = {
  recipientName: 'Alex Morgan',
  recipientEmail: 'alex@example.com',
  temporaryPassword: 'Example password',
  resetLink: 'https://example.com/reset-password',
  academicYear: '25/26',
  semester: '1.2',
  deadline: '05/02/2026',
  courseCode: 'ICT 2101',
  courseName: 'Database Systems',
  inChargeName: 'Taylor Lee',
  firstMarkerName: 'Sam Silva',
  markingLink: 'https://example.com/second-marking-portal',
  year: '2026',
};

type Field = keyof typeof sampleFields;
export type EmailValues = Partial<Record<Field, string>>;
export interface EmailDefinition {
  name: string;
  group: string;
  description: string;
  fields: Field[];
  requiredFields: Field[];
  defaults: EmailContent;
}

function template(
  group: string,
  name: string,
  description: string,
  fields: Field[],
  subject: string,
  heading: string,
  message: string,
  requiredFields: Field[] = [],
): EmailDefinition {
  return {
    name,
    group,
    description,
    fields: ['recipientName', ...fields, 'year'],
    requiredFields,
    defaults: {
      subject,
      body: `<h2>${heading}</h2><p>Dear <strong>{{recipientName}}</strong>,</p>${message}<hr><p>Metropolitan University of Technology — Examinations Division</p>`,
      appearance: {
        background: '#f1f5f9',
        surface: '#ffffff',
        text: '#1e293b',
        accent: '#1e3a5f',
        font: 'Arial',
        width: 600,
        padding: 32,
      },
    },
  };
}

const courseFields: Field[] = ['courseCode', 'courseName'];
const course = '<strong>{{courseCode}} — {{courseName}}</strong>';
const held = `<p>The examination for ${course} has been conducted.</p>`;
const request = `<p>The first marking evaluation for ${course} has been completed and submitted.</p>`;
const markingLink = '<p><a href="{{markingLink}}">Access the second marking sheet</a></p>';

export const emailCatalog = {
  welcome: template(
    'Accounts',
    'Account welcome',
    'Sent when a student portal account is created.',
    ['recipientEmail', 'temporaryPassword'],
    'Your Academic Portal Account Has Been Created',
    'Welcome to the academic portal',
    '<p>Your account is ready. Sign in to register for courses, view examination schedules and track your academic results.</p><h3>Your login credentials</h3><p>Email address: <strong>{{recipientEmail}}</strong><br>Temporary password: <strong>{{temporaryPassword}}</strong></p><p>Change your password when you first sign in and keep your credentials confidential.</p><p>If you did not expect this email, please contact the Examinations Division.</p>',
    ['recipientEmail', 'temporaryPassword'],
  ),
  recovery: template(
    'Accounts',
    'Password recovery',
    'Sent when a user requests a password reset.',
    ['resetLink'],
    'Reset your academic portal password',
    'Password recovery',
    '<p>Use the link below to choose a new password. This link expires in 15 minutes.</p><p><a href="{{resetLink}}">Reset my password</a></p><p>If you did not request this change, you can ignore this email.</p>',
    ['resetLink'],
  ),
  registration: template(
    'Students',
    'Registration window open',
    'Sent to students when course registration opens for their batch.',
    ['academicYear', 'semester', 'deadline'],
    'Course Registration Window Open — Semester {{semester}}',
    'Registration window open',
    '<p>Course registration for academic year <strong>{{academicYear}}</strong>, semester <strong>{{semester}}</strong> is now open.</p><p>Please sign in and register your courses by <strong>{{deadline}}</strong>.</p>',
  ),
  results: template(
    'Students',
    'Results published',
    'Sent to students when their semester results are published.',
    ['academicYear', 'semester'],
    'Academic Results Published — Semester {{semester}}',
    'Results published',
    '<p>Your academic results for <strong>batch {{academicYear}} — semester {{semester}}</strong> have been published. Sign in to view your grade sheets and GPA summary.</p>',
  ),
  'first-marker-collection': template(
    'Marking',
    'First marker · collection',
    'Sent when the first marker collects the papers and enters the marks.',
    courseFields,
    'Exam Held: Paper Packet Ready for Collection - {{courseCode}}',
    'Examination conducted',
    held +
      '<p>Please collect the examination paper packet from the Assistant Registrar (AR) Office to begin first marking and enter the marks into the system.</p>',
  ),
  'first-marker-dispatch': template(
    'Marking',
    'First marker · handover',
    'Sent when a first marker returns their marksheet to the course in-charge.',
    [...courseFields, 'inChargeName'],
    'Exam Held Notification & Paper Packet Notice - {{courseCode}}',
    'Examination conducted',
    held +
      '<p>You will receive the examination paper packet in due time. Please mark the papers and send the completed marksheet personally to <strong>{{inChargeName}}</strong>, who will enter the marks into the system.</p>',
  ),
  'in-charge-assigned': template(
    'Marking',
    'Course in-charge · assigned marker',
    'Sent to the course in-charge when a named first marker handles the papers.',
    [...courseFields, 'firstMarkerName'],
    'Exam Held Notification (Course In-Charge) - {{courseCode}}',
    'Course in-charge responsibilities',
    held +
      '<p>Once <strong>{{firstMarkerName}}</strong> evaluates the paper packet and sends you the marksheet, enter the marks into the Marks Registry.</p>',
  ),
  'in-charge-coordination': template(
    'Marking',
    'Course in-charge · coordination',
    'Sent to the course in-charge when no first marker is named.',
    courseFields,
    'Exam Held Notification (Course In-Charge) - {{courseCode}}',
    'Course in-charge responsibilities',
    held +
      '<p>Please coordinate the first marking marksheet and enter the marks into the Marks Registry.</p>',
  ),
  'second-marker-internal': template(
    'Marking',
    'Second marker · internal',
    'Invites an internal second marker to collect papers and open their evaluation sheet.',
    [...courseFields, 'markingLink'],
    '2nd Marking Evaluation Request & Access Link - {{courseCode}}',
    'Second marking evaluation',
    request +
      '<p>Please visit the Assistant Registrar (AR) Office to collect the physical examination paper packet. Use your secure link to access the evaluation sheet.</p>' +
      markingLink,
    ['markingLink'],
  ),
  'second-marker-external': template(
    'Marking',
    'Second marker · external',
    'Sends evaluation access and dispatch instructions to an external second marker.',
    [...courseFields, 'markingLink'],
    '2nd Marking Evaluation Request & Access Link - {{courseCode}}',
    'Second marking evaluation',
    request +
      '<p>You will receive the physical examination paper packet by courier. Use your secure link to access the evaluation sheet.</p>' +
      markingLink,
    ['markingLink'],
  ),
  'marking-complete': template(
    'Marking',
    'Second marking complete',
    'Sent to the course in-charge when second marking is submitted.',
    courseFields,
    '2nd Marking Completed for {{courseCode}} — Action Required',
    'Second marking evaluation completed',
    `<p>The second marker has submitted the evaluation for ${course}.</p><p>Sign in to review the highlighted changes and choose the maximum, minimum or average mark for each record to compile the detailed marksheet.</p>`,
  ),
} satisfies Record<string, EmailDefinition>;

export type EmailId = keyof typeof emailCatalog;
