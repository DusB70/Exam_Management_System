import * as dotenv from 'dotenv';
import * as path from 'path';

// Load .env.local from the monorepo root
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seed...');

  // Safety guard: never mutate an already-populated database unless explicitly opted in
  const [existingDeptCount, existingUserCount, existingCourseCount] = await Promise.all([
    prisma.department.count(),
    prisma.user.count(),
    prisma.course.count(),
  ]);

  if (
    (existingDeptCount > 0 || existingUserCount > 1 || existingCourseCount > 0) &&
    process.env.ALLOW_SEED_ON_POPULATED_DB !== 'true'
  ) {
    console.log(
      '⚠️ Database already populated; skipping seed. Set ALLOW_SEED_ON_POPULATED_DB=true to run explicitly.',
    );
    return;
  }

  const {
    DEMO_ADMIN_PASSWORD,
    DEMO_STAFF_PASSWORD,
    DEMO_LECTURER_PASSWORD,
    DEMO_STUDENT_PASSWORD,
  } = process.env;
  if (
    !DEMO_ADMIN_PASSWORD ||
    !DEMO_STAFF_PASSWORD ||
    !DEMO_LECTURER_PASSWORD ||
    !DEMO_STUDENT_PASSWORD
  ) {
    throw new Error('Set the four DEMO_*_PASSWORD variables before seeding demo accounts.');
  }

  // ─── 1. Roles ────────────────────────────────────────────────────────────
  const roles = [
    { role_id: 1, role_name: 'Administrator' },
    { role_id: 2, role_name: 'Exam Division Staff' },
    { role_id: 3, role_name: 'Lecturer' },
    { role_id: 4, role_name: 'Student' },
  ];

  for (const role of roles) {
    await prisma.role.upsert({
      where: { role_id: role.role_id },
      update: { role_name: role.role_name },
      create: role,
    });
  }
  console.log('✅ Roles seeded');

  // ─── 2. Departments ──────────────────────────────────────────────────────
  const activeDepartments = [
    {
      department_name: 'Department of Information and Communication Technology',
      department_code: 'ITT',
    },
    {
      department_name: 'Department of Electrical and Electronic Technology',
      department_code: 'EET',
    },
    { department_name: 'Department of Materials Technology', department_code: 'MTT' },
    { department_name: 'Department of Bio Process Technology', department_code: 'BPT' },
    { department_name: 'Department of Food Technology', department_code: 'FDT' },
  ];

  const seededDepts: Record<string, any> = {};

  for (const dept of activeDepartments) {
    const d = await prisma.department.upsert({
      where: { department_code: dept.department_code },
      update: { department_name: dept.department_name, parent_department_id: null },
      create: { department_name: dept.department_name, department_code: dept.department_code },
    });
    seededDepts[dept.department_code] = d;
  }
  console.log('✅ Departments seeded');

  // ─── 3. Degrees ──────────────────────────────────────────────────────────
  const degrees = [
    {
      degree_name: 'Bachelor of Biosystems Technology',
      degree_code: 'BBST',
      department_code: 'BPT',
    },
    {
      degree_name: 'Bachelor of Engineering Technology',
      degree_code: 'BET',
      department_code: 'EET',
    },
    {
      degree_name: 'Bachelor of Information and Communication Technology',
      degree_code: 'BICT',
      department_code: 'ITT',
    },
  ];

  const seededDegrees: Record<string, any> = {};

  for (const deg of degrees) {
    const dept = seededDepts[deg.department_code];
    const d = await prisma.degree.upsert({
      where: { degree_code: deg.degree_code },
      update: { degree_name: deg.degree_name, department_id: dept.department_id },
      create: {
        degree_name: deg.degree_name,
        degree_code: deg.degree_code,
        department_id: dept.department_id,
      },
    });
    seededDegrees[deg.degree_code] = d;
  }
  console.log('✅ Degrees seeded');

  // ─── 4. Specializations ──────────────────────────────────────────────────
  // Upsert real specializations safely without wiping existing specialization records

  const specializations = [
    {
      specialization_name: 'Electrical and Electronic Technology',
      specialization_code: 'EET',
      degree_code: 'BET',
      dept_code: 'EET',
    },
    {
      specialization_name: 'Materials Technology',
      specialization_code: 'MTT',
      degree_code: 'BET',
      dept_code: 'MTT',
    },
    {
      specialization_name: 'Bio Process Technology',
      specialization_code: 'BPT',
      degree_code: 'BBST',
      dept_code: 'BPT',
    },
    {
      specialization_name: 'Food Technology',
      specialization_code: 'FDT',
      degree_code: 'BBST',
      dept_code: 'FDT',
    },
  ];

  for (const spec of specializations) {
    const deg = seededDegrees[spec.degree_code];
    const dept = seededDepts[spec.dept_code];
    await prisma.specialization.upsert({
      where: {
        degree_id_specialization_code: {
          degree_id: deg.degree_id,
          specialization_code: spec.specialization_code,
        },
      },
      update: {
        specialization_name: spec.specialization_name,
        department_id: dept.department_id,
      },
      create: {
        specialization_name: spec.specialization_name,
        specialization_code: spec.specialization_code,
        degree_id: deg.degree_id,
        department_id: dept.department_id,
      },
    });
  }
  console.log('✅ Specializations seeded');

  // ─── 5. Users ────────────────────────────────────────────────────────────
  const SALT_ROUNDS = 10;

  // Admin
  const adminHash = await bcrypt.hash(DEMO_ADMIN_PASSWORD, SALT_ROUNDS);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@ems.com' },
    update: process.env.RESET_ADMIN_PASSWORD === 'true' ? { password_hash: adminHash } : {},
    create: {
      full_name: 'System Administrator',
      name_with_initials: 'S. Administrator',
      email: 'admin@ems.com',
      password_hash: adminHash,
      role_id: 1,
      is_active: true,
      nic_no: '199000000001',
      date_of_birth: new Date('1990-01-01'),
      phone_number: '0712345678',
      address: 'No. 1, Admin Road, Colombo',
    },
  });
  console.log(`✅ Admin user seeded (id: ${admin.user_id})`);

  // Exam Division Staff
  const staffHash = await bcrypt.hash(DEMO_STAFF_PASSWORD, SALT_ROUNDS);
  const staff = await prisma.user.upsert({
    where: { email: 'staff@ems.com' },
    update: { password_hash: staffHash },
    create: {
      full_name: 'Exam Division Staff',
      name_with_initials: 'E.D. Staff',
      email: 'staff@ems.com',
      password_hash: staffHash,
      role_id: 2,
      is_active: true,
      nic_no: '199100000002',
      date_of_birth: new Date('1991-02-02'),
      phone_number: '0722345678',
      address: 'No. 2, Staff Lane, Colombo',
    },
  });
  console.log(`✅ Staff user seeded (id: ${staff.user_id})`);

  // Lecturer
  const lecturerHash = await bcrypt.hash(DEMO_LECTURER_PASSWORD, SALT_ROUNDS);
  const lecturer = await prisma.user.upsert({
    where: { email: 'lecturer@ems.com' },
    update: { password_hash: lecturerHash },
    create: {
      full_name: 'Demo Lecturer',
      name_with_initials: 'D. Lecturer',
      email: 'lecturer@ems.com',
      password_hash: lecturerHash,
      role_id: 3,
      is_active: true,
      nic_no: '198500000003',
      date_of_birth: new Date('1985-03-03'),
      phone_number: '0732345678',
      address: 'No. 3, Lecturer Street, Kandy',
    },
  });
  // Lecturer sub-profile (required by the system)
  const ittDept = seededDepts['ITT'];
  await prisma.lecturer.upsert({
    where: { user_id: lecturer.user_id },
    update: { department_id: ittDept.department_id },
    create: {
      user_id: lecturer.user_id,
      employee_number: 'EMP-001',
      department_id: ittDept.department_id,
      specialization: 'General',
    },
  });
  console.log(`✅ Lecturer user seeded (id: ${lecturer.user_id})`);

  // Student
  const studentHash = await bcrypt.hash(DEMO_STUDENT_PASSWORD, SALT_ROUNDS);
  const student = await prisma.user.upsert({
    where: { email: 'student@ems.com' },
    update: { password_hash: studentHash },
    create: {
      full_name: 'Demo Student',
      name_with_initials: 'D. Student',
      email: 'student@ems.com',
      password_hash: studentHash,
      role_id: 4,
      is_active: true,
      nic_no: '200200000004',
      date_of_birth: new Date('2002-04-04'),
      phone_number: '0742345678',
      address: 'No. 4, Student Road, Galle',
    },
  });
  // Student sub-profile (required by the system)
  const bictDegree = seededDegrees['BICT'];
  await prisma.student.upsert({
    where: { user_id: student.user_id },
    update: { degree_id: bictDegree.degree_id, batch: '21/22' },
    create: {
      user_id: student.user_id,
      registration_number: 'STU-2024-001',
      index_number: 'IDX-2024-001',
      degree_id: bictDegree.degree_id,
      batch: '21/22',
      specialization_id: null, // First year has no specialization
    },
  });
  console.log(`✅ Student user seeded (id: ${student.user_id})`);

  console.log('\n🎉 Seed complete. Demo account passwords are set in the environment.');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
