'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { UserRole } from '@ems/shared';
import LecturerAssignmentDialog from '../../../components/courses/lecturer-assignment-dialog';
import { apiClient } from '../../../lib/api-client';
import { useAuthStore } from '../../../store/authStore';

interface AssignmentCourse {
  course_id: number;
  course_code: string;
  course_name: string;
}

export default function LecturerAssignmentPage() {
  const user = useAuthStore((state) => state.user);
  const isHead = user?.role === UserRole.LECTURER && user.isHead;
  const [selected, setSelected] = useState<AssignmentCourse | null>(null);
  const options = useQuery({
    queryKey: ['hod-assignment-options', user?.id],
    enabled: !!isHead,
    queryFn: async () => (await apiClient.get('/courses/hod/assignments')).data.data,
  });

  if (!isHead) return <p>Department head access is required.</p>;
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-bold">Lecturer Assignment</h1>
      {options.isLoading && <p>Loading department courses…</p>}
      {options.isError && <p role="alert">Unable to load lecturer assignments.</p>}
      {options.data && (
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {options.data.courses.length === 0 && (
            <p className="p-4">Your department has no courses.</p>
          )}
          {options.data.courses.map((course: AssignmentCourse) => (
            <div key={course.course_id} className="flex items-center justify-between gap-4 p-4">
              <span>
                <strong>{course.course_code}</strong> {course.course_name}
              </span>
              <button
                className="text-sm font-semibold text-primary"
                onClick={() => setSelected(course)}
              >
                Assign lecturers
              </button>
            </div>
          ))}
        </div>
      )}
      {selected && options.data && (
        <LecturerAssignmentDialog
          open
          courseId={selected.course_id}
          courseName={selected.course_name}
          courseCode={selected.course_code}
          departmentHeadLecturers={options.data.lecturers}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
