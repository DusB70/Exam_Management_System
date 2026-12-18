'use client';

import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Mail, Paintbrush, RotateCcw, Save } from 'lucide-react';
import { emailFonts, type EmailTemplate, type EmailContent, UserRole } from '@ems/shared';
import RouteGuard from '@/components/auth/route-guard';
import BodyEditor from '@/components/email-templates/body-editor';
import styles from '@/components/email-templates/editor.module.css';
import { apiClient } from '@/lib/api-client';
import { useConfirm } from '@/hooks/use-confirm';
import { useToast } from '@/hooks/use-toast';

const roles = [UserRole.ADMINISTRATOR, UserRole.EXAM_DIVISION_STAFF];
const queryKey = ['email-templates'];
const primary =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50';
const colors = {
  background: 'Page background',
  surface: 'Message background',
  text: 'Body text',
  accent: 'Accent and links',
} as const;

function errorMessage(error: unknown, fallback: string) {
  const detail = isAxiosError(error) && error.response?.data?.message;
  return typeof detail === 'string' ? detail : fallback;
}

function Editor({
  template,
  templates,
  select,
  onSave,
  reload,
}: {
  template: EmailTemplate;
  templates: EmailTemplate[];
  select: (id: string) => void;
  onSave: (saved: Pick<EmailTemplate, 'revision' | 'content'>) => void;
  reload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(template.content);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [preview, setPreview] = useState<{ subject: string; htmlContent: string } | null>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const dirty = JSON.stringify(draft) !== JSON.stringify(template.content);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function appearance(patch: Partial<EmailContent['appearance']>) {
    setDraft((current) => ({ ...current, appearance: { ...current.appearance, ...patch } }));
  }

  const discard = () =>
    !dirty ||
    confirm({
      title: 'Discard unsaved changes?',
      message: 'Your edits to this email template will be lost.',
      confirmText: 'Discard changes',
      variant: 'destructive',
    });

  async function save() {
    if (
      !(await confirm({
        title: 'Save email template?',
        message: `Future “${template.name}” emails will use this subject, body and appearance.`,
        confirmText: 'Save template',
        variant: 'primary',
      }))
    )
      return;
    setBusy(true);
    try {
      const { data } = await apiClient.put(`/email-templates/${template.id}`, {
        content: draft,
        revision: template.revision,
      });
      onSave(data.data);
      toast.success('Email template saved.');
    } catch (error) {
      setConflict(isAxiosError(error) && error.response?.status === 409);
      toast.error(errorMessage(error, 'Could not save the email template.'));
    } finally {
      setBusy(false);
    }
  }

  async function showPreview() {
    setBusy(true);
    try {
      const { data } = await apiClient.post(`/email-templates/${template.id}/preview`, {
        content: draft,
      });
      setPreview(data.data);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not preview the email template.'));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (
      await confirm({
        title: 'Restore the default template?',
        message:
          'Replace the current draft with the original subject, message and appearance? Save to apply it to outgoing emails.',
        confirmText: 'Restore draft',
        variant: 'warning',
      })
    ) {
      setDraft(template.defaults);
      setPreview(null);
      toast.info('Default template loaded into the editor.');
    }
  }

  return (
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <label className="w-full text-sm font-medium sm:max-w-sm">
          Email type
          <select
            className={styles.input}
            aria-label="Email type"
            value={template.id}
            onChange={async (e) => {
              const id = e.target.value;
              if (await discard()) select(id);
            }}
          >
            {Array.from(new Set(templates.map((t) => t.group))).map((group) => (
              <optgroup key={group} label={group}>
                {templates
                  .filter((t) => t.group === group)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <span className="mr-1 text-xs text-muted-foreground" role="status">
              Unsaved changes
            </span>
          )}
          <button
            type="button"
            className={styles.button}
            onClick={preview ? () => setPreview(null) : showPreview}
          >
            <Eye className="mr-1 inline" size={16} />
            {preview ? 'Back to editor' : 'Preview email'}
          </button>
          <button type="button" className={primary} disabled={!dirty || conflict} onClick={save}>
            <Save size={16} />
            Save template
          </button>
        </div>
      </div>
      {conflict && (
        <div role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">
          A newer version is available.{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={async () => {
              if (await discard()) await reload();
            }}
          >
            Load latest template
          </button>
        </div>
      )}
      {preview ? (
        <section className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="border-b border-border p-5">
            <p className="text-sm text-muted-foreground">Preview with sample recipient details</p>
            <h2 className="mt-1 text-lg font-semibold">{preview.subject}</h2>
          </div>
          <iframe
            title="Email preview"
            sandbox=""
            srcDoc={preview.htmlContent}
            className="block h-[600px] w-full border-0"
          />
        </section>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_220px]">
          <section className="min-w-0 space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5">
            <header>
              <h2 className="text-xl font-semibold">{template.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{template.description}</p>
            </header>
            <div>
              <div className="flex items-center justify-between gap-3">
                <label className="text-sm font-semibold" htmlFor="email-subject">
                  Subject
                </label>
                <select
                  aria-label="Insert subject field"
                  className={styles.select}
                  value=""
                  onChange={(e) => {
                    const field = `{{${e.target.value}}}`;
                    const start = subjectRef.current?.selectionStart ?? draft.subject.length;
                    const end = subjectRef.current?.selectionEnd ?? start;
                    setDraft({
                      ...draft,
                      subject: draft.subject.slice(0, start) + field + draft.subject.slice(end),
                    });
                    requestAnimationFrame(() => {
                      subjectRef.current?.focus();
                      subjectRef.current?.setSelectionRange(
                        start + field.length,
                        start + field.length,
                      );
                    });
                  }}
                >
                  <option value="" disabled>
                    Insert field
                  </option>
                  {template.fields
                    .filter((f) => !['temporaryPassword', 'resetLink', 'markingLink'].includes(f))
                    .map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                </select>
              </div>
              <input
                id="email-subject"
                ref={subjectRef}
                maxLength={250}
                value={draft.subject}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                className={styles.input}
              />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Email body</h3>
              <BodyEditor
                content={draft}
                fields={template.fields}
                required={template.requiredFields}
                disabled={busy}
                onChange={(body) => setDraft((current) => ({ ...current, body }))}
              />
            </div>
          </section>
          <aside className="space-y-5 rounded-xl border border-border bg-card p-4 text-sm">
            <h2 className="flex items-center gap-2 font-semibold">
              <Paintbrush size={16} />
              Appearance
            </h2>
            {Object.entries(colors).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-2">
                {label}
                <input
                  type="color"
                  className="h-7 w-9 cursor-pointer rounded border border-border bg-card"
                  value={draft.appearance[key as keyof typeof colors]}
                  onChange={(e) => appearance({ [key]: e.target.value })}
                />
              </label>
            ))}
            <label className="block">
              Default font
              <select
                className={styles.input}
                aria-label="Default font"
                value={draft.appearance.font}
                onChange={(e) =>
                  appearance({ font: e.target.value as EmailContent['appearance']['font'] })
                }
              >
                {emailFonts.map((font) => (
                  <option key={font}>{font}</option>
                ))}
              </select>
            </label>
            {(['width', 'padding'] as const).map((key) => (
              <label key={key} className="block">
                <span className="flex justify-between">
                  {key === 'width' ? 'Message width' : 'Inner spacing'}
                  <span className="text-muted-foreground">{draft.appearance[key]} px</span>
                </span>
                <input
                  aria-label={key === 'width' ? 'Message width' : 'Inner spacing'}
                  type="range"
                  className="mt-2 w-full accent-primary"
                  min={key === 'width' ? 320 : 0}
                  max={key === 'width' ? 900 : 64}
                  step={key === 'width' ? 10 : 2}
                  value={draft.appearance[key]}
                  onChange={(e) => appearance({ [key]: Number(e.target.value) })}
                />
              </label>
            ))}
            <button type="button" className={styles.button} onClick={restore}>
              <RotateCcw size={14} className="mr-1 inline" />
              Restore default
            </button>
          </aside>
        </div>
      )}
    </fieldset>
  );
}

function Templates() {
  const [id, select] = useState('');
  const toast = useToast();
  const cache = useQueryClient();
  const reportedError = useRef<Error | null>(null);
  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<EmailTemplate[]> =>
      (await apiClient.get('/email-templates')).data.data,
  });
  useEffect(() => {
    if (query.error && reportedError.current !== query.error) {
      reportedError.current = query.error;
      toast.error('Could not load email templates.');
    }
  }, [query.error, toast]);
  const template = query.data?.find((t) => t.id === id) ?? query.data?.[0];
  return (
    <div className="space-y-6">
      <header>
        <div className="flex items-center gap-3">
          <Mail className="text-primary" size={26} />
          <h1 className="text-3xl font-bold tracking-tight">Email Templates</h1>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Manage the messages EMS sends to students, staff and markers.
        </p>
      </header>
      {query.isPending ? (
        <p role="status">Loading email templates…</p>
      ) : query.isError ? (
        <div role="alert">
          Email templates could not be loaded.{' '}
          <button className={styles.button} onClick={() => query.refetch()}>
            Retry
          </button>
        </div>
      ) : (
        template &&
        query.data && (
          <Editor
            key={template.id + '-' + template.revision}
            template={template}
            templates={query.data}
            select={select}
            reload={async () => {
              await query.refetch();
            }}
            onSave={(saved) =>
              cache.setQueryData<EmailTemplate[]>(queryKey, (data) =>
                data?.map((t) => (t.id === template.id ? { ...t, ...saved } : t)),
              )
            }
          />
        )
      )}
    </div>
  );
}

export default function EmailTemplatesPage() {
  return (
    <RouteGuard allowedRoles={roles}>
      <Templates />
    </RouteGuard>
  );
}
