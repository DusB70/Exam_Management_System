export enum UserRole {
  ADMINISTRATOR = 'Administrator',
  EXAM_DIVISION_STAFF = 'Exam Division Staff',
  LECTURER = 'Lecturer',
  STUDENT = 'Student',
}

export const LECTURER_DESIGNATIONS = [
  'Temporary Asst Lecturer',
  'Lecturer on Assignment Basis',
  'Lecturer Probationary',
  'Lecturer Unconfirmed',
  'Lecturer',
  'Senior Lecturer Grade II',
  'Senior Lecturer Grade I',
  'Associate Professor',
  'Professor',
  'Senior Professor',
] as const;

export const USER_ROLES = [
  UserRole.ADMINISTRATOR,
  UserRole.EXAM_DIVISION_STAFF,
  UserRole.LECTURER,
  UserRole.STUDENT,
];
export const TIMETABLE_COMPONENTS = ['Single', 'T', 'P', 'T+P'] as const;
export type TimetableComponent = (typeof TIMETABLE_COMPONENTS)[number];
