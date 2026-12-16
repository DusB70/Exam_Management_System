'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

function isComplete(form: HTMLFormElement) {
  const requiredTextFields = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input[type="text"][required], textarea[required]',
  );
  return (
    form.matches(':valid') && Array.from(requiredTextFields).every((field) => field.value.trim())
  );
}

export function RequestForm({
  children,
  onSubmit,
  submitLabel,
  isSubmitting,
  selectionComplete = true,
}: {
  children: ReactNode;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  submitLabel: string;
  isSubmitting: boolean;
  selectionComplete?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [complete, setComplete] = useState(false);

  // Check after fields and their values have been rendered, including added or removed subject rows.
  useEffect(() => {
    if (formRef.current) setComplete(isComplete(formRef.current));
  });

  const ready = complete && selectionComplete;

  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        if (isSubmitting || !selectionComplete || !isComplete(event.currentTarget)) {
          event.preventDefault();
          return;
        }
        onSubmit(event);
      }}
      className="space-y-6"
    >
      {children}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/60 pt-4">
        {!ready && (
          <p className="mr-auto text-xs text-muted-foreground">
            Complete the required fields to submit.
          </p>
        )}
        <button
          type="submit"
          disabled={!ready || isSubmitting}
          className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition enabled:hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? 'Submitting…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
