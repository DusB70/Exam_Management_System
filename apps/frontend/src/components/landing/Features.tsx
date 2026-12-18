'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '../../lib/api-client';
import { BookOpen, ClipboardCheck, BarChart3, FileText, Files, Users } from 'lucide-react';

const features = [
  [
    BookOpen,
    'Registration',
    'Choose semester courses and register for exams during the active registration period.',
  ],
  [
    ClipboardCheck,
    'Marking',
    'Enter marks individually or upload a spreadsheet, then submit them for review.',
  ],
  [BarChart3, 'Results', 'Check published grades and semester GPA in your student portal.'],
  [
    FileText,
    'Requests',
    'Submit medical documents, apply for a grace chance or request a re-correction.',
  ],
  [Files, 'Reports', 'Download result sheets and prepare academic broadsheets for review.'],
  [
    Users,
    'Role-based access',
    'Sign in as a student, lecturer, exam division staff member or administrator.',
  ],
] as const;

export default function Features() {
  const [stats, setStats] = useState<Record<string, number>>();
  useEffect(() => {
    const controller = new AbortController();
    apiClient
      .get('/public-stats', { signal: controller.signal })
      .then((res) => setStats(res.data?.data))
      .catch(() => setStats(undefined));
    return () => controller.abort();
  }, []);
  return (
    <section id="features" className="chapter">
      <p className="kicker">Features</p>
      <h2>
        One portal for <em>exams.</em>
      </h2>
      <div className="services">
        {features.map(([Icon, title, body]) => (
          <article key={title}>
            <Icon size={30} strokeWidth={1.5} />
            <h3>{title}</h3>
            <p>{body}</p>
          </article>
        ))}
      </div>
      {stats && (
        <dl className="numbers">
          {['students', 'lecturers', 'courses'].map((key) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{stats[key]?.toLocaleString('en-US')}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
