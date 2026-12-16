'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';

export interface MedicalExamSubject {
  timetable_id: number;
  exam_name: string;
  course_id: number;
  course_code: string;
  title: string;
  semester: string;
  date: string;
  status: 'AVAILABLE' | 'SUBMITTED' | 'EXPIRED' | 'UPCOMING';
  deadline: { date: string; days_remaining: number } | null;
}

const statusLabels: Record<MedicalExamSubject['status'], string> = {
  AVAILABLE: 'Available to apply',
  SUBMITTED: 'Already submitted',
  EXPIRED: 'Deadline passed',
  UPCOMING: 'Exam upcoming',
};

function remainingDays(days: number) {
  if (days === 0) return 'Due today';
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
}

function subjectLabel(subject: MedicalExamSubject) {
  return `${subject.course_code} — ${subject.title}`;
}

export function MedicalExamPicker({
  options,
  selected,
  onChange,
  loading,
  failed,
}: {
  options: MedicalExamSubject[];
  selected: MedicalExamSubject[];
  onChange: (subjects: MedicalExamSubject[]) => void;
  loading: boolean;
  failed: boolean;
}) {
  const [semester, setSemester] = useState('');
  const [exam, setExam] = useState('');
  const semesters = Array.from(new Set(options.map((subject) => subject.semester))).sort();
  const exams = Array.from(new Set(options.map((subject) => subject.exam_name)));
  const selectedByCourse = new Map(
    selected.map((subject) => [subject.course_id, subject.timetable_id]),
  );
  const optionsById = new Map(options.map((subject) => [subject.timetable_id, subject]));
  const subjects = options.filter((subject) =>
    exam ? subject.exam_name === exam : Boolean(semester && subject.semester === semester),
  );
  const fieldClass =
    'w-full rounded-xl border border-border/80 bg-secondary/30 px-3 py-2.5 text-sm';

  function addSubject(subject: MedicalExamSubject) {
    if (subject.status !== 'AVAILABLE' || selectedByCourse.has(subject.course_id)) return;
    onChange([...selected, subject]);
  }

  if (loading)
    return <p className="text-sm text-muted-foreground">Loading your missed exam options…</p>;
  if (failed)
    return (
      <p role="alert" className="text-sm text-destructive">
        Could not load your timetable. Reopen this form to try again.
      </p>
    );
  if (!options.length)
    return (
      <p className="text-sm text-muted-foreground">
        No published examinations were found for your registered subjects.
      </p>
    );

  return (
    <fieldset className="space-y-4">
      <legend className="mb-2 text-sm font-bold">Missed examinations</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 text-sm font-medium">
          <label htmlFor="medical-semester">Semester</label>
          <select
            id="medical-semester"
            className={fieldClass}
            value={semester}
            onChange={(event) => {
              setSemester(event.target.value);
              setExam('');
            }}
          >
            <option value="">Select a semester</option>
            {semesters.map((value) => (
              <option key={value} value={value}>
                Semester {value}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1 text-sm font-medium">
          <label htmlFor="medical-exam">Examination</label>
          <select
            id="medical-exam"
            className={fieldClass}
            value={exam}
            onChange={(event) => {
              setExam(event.target.value);
              setSemester('');
            }}
          >
            <option value="">Select an examination</option>
            {exams.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {!exam && !semester ? (
        <p className="text-sm text-muted-foreground">
          Select an examination or a semester to see its subjects.
        </p>
      ) : subjects.length > 0 ? (
        <ul className="max-h-48 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border">
          {subjects.map((subject) => {
            const selectedId = selectedByCourse.get(subject.course_id);
            const checked = selectedId === subject.timetable_id;
            const selectedElsewhere = selectedId !== undefined && !checked;
            const disabled = subject.status !== 'AVAILABLE' || selectedElsewhere;
            return (
              <li key={subject.timetable_id}>
                <label
                  className={`flex items-center gap-3 px-3 py-2 text-sm ${disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-secondary/50'}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={(event) =>
                      event.target.checked
                        ? addSubject(subject)
                        : onChange(
                            selected.filter((item) => item.timetable_id !== subject.timetable_id),
                          )
                    }
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{subjectLabel(subject)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {exam ? `Semester ${subject.semester}` : subject.exam_name} · {subject.date}
                    </span>
                    {subject.deadline && (
                      <span className="block text-xs text-muted-foreground">
                        Submit by {subject.deadline.date}
                      </span>
                    )}
                  </span>
                  <span
                    className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold ${
                      subject.status === 'SUBMITTED'
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                        : disabled
                          ? 'bg-secondary text-muted-foreground'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {subject.status === 'AVAILABLE' && selectedElsewhere
                      ? 'Selected in another exam'
                      : subject.deadline
                        ? remainingDays(subject.deadline.days_remaining)
                        : statusLabels[subject.status]}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No subjects found for this selection.</p>
      )}
      {selected.length > 0 && (
        <ul aria-label="Selected missed subjects" className="space-y-2">
          {selected.map((subject) => {
            const current = optionsById.get(subject.timetable_id);
            return (
              <li
                key={subject.timetable_id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2"
              >
                <div>
                  <p className="text-sm font-semibold">{subjectLabel(subject)}</p>
                  <p className="text-xs text-muted-foreground">
                    {subject.exam_name} · Semester {subject.semester} · {subject.date}
                  </p>
                  {current?.status !== 'AVAILABLE' && (
                    <p className="text-xs font-semibold text-destructive">
                      {current ? statusLabels[current.status] : 'No longer on your timetable'}.
                      Remove to continue.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${subjectLabel(subject)}`}
                  onClick={() =>
                    onChange(selected.filter((item) => item.timetable_id !== subject.timetable_id))
                  }
                  className="rounded-lg p-2 text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
