'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Eye } from 'lucide-react';
import { apiClient } from '../../lib/api-client';

type Preview = { url: string; type: 'image' | 'pdf' } | 'unavailable';

export function AttachmentPreview({ filename, label }: { filename: string; label: string }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLAnchorElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const focusOnOpen = useRef(false);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [preview, setPreview] = useState<Preview>();
  const path = `/requests/files/${encodeURIComponent(filename)}`;
  const isOpen = anchor !== null;

  function showPreview() {
    clearTimeout(closeTimer.current);
    setAnchor(trigger.current?.getBoundingClientRect() ?? null);
  }

  function scheduleClose() {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      if (document.activeElement !== popup.current) setAnchor(null);
    }, 150);
  }

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!isOpen) return;
    if (focusOnOpen.current) {
      popup.current?.focus({ preventScroll: true });
      focusOnOpen.current = false;
    }

    const close = () => setAnchor(null);
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.current?.contains(target) && !popup.current?.contains(target)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement === popup.current) trigger.current?.focus();
      close();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    let objectUrl: string | undefined;
    setPreview(undefined);

    apiClient
      .get<Blob>(path, { responseType: 'blob', signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const mime = data.type.split(';')[0];
        const type = mime.startsWith('image/')
          ? 'image'
          : mime === 'application/pdf'
            ? 'pdf'
            : null;
        if (!type) {
          setPreview('unavailable');
          return;
        }
        objectUrl = URL.createObjectURL(data);
        setPreview({ url: objectUrl, type });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreview('unavailable');
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, path]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-expanded={isOpen}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'touch') showPreview();
        }}
        onPointerLeave={scheduleClose}
        onClick={() => {
          if (isOpen) {
            popup.current?.focus({ preventScroll: true });
            return;
          }
          focusOnOpen.current = true;
          showPreview();
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-secondary/60"
      >
        <Eye className="size-3.5" /> {label}
      </button>
      {anchor &&
        createPortal(
          <a
            ref={popup}
            href={apiClient.getUri({ url: path })}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${label.toLowerCase()} in a new tab`}
            onPointerEnter={() => clearTimeout(closeTimer.current)}
            onPointerLeave={scheduleClose}
            onBlur={() => setAnchor(null)}
            className="fixed z-50 w-60 rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            style={{
              left: Math.max(8, Math.min(anchor.right - 240, window.innerWidth - 248)),
              ...(window.innerHeight - anchor.bottom < 225 && anchor.top >= 225
                ? { bottom: window.innerHeight - anchor.top + 4 }
                : { top: anchor.bottom + 4 }),
            }}
          >
            <div className="flex h-40 items-center justify-center overflow-hidden rounded-lg bg-muted text-center text-xs text-muted-foreground">
              {preview === undefined ? (
                'Loading preview…'
              ) : preview === 'unavailable' ? (
                'Preview unavailable'
              ) : preview.type === 'image' ? (
                <img
                  src={preview.url}
                  alt={label}
                  onError={() => setPreview('unavailable')}
                  className="size-full object-contain"
                />
              ) : (
                <iframe
                  src={`${preview.url}#toolbar=0&navpanes=0&zoom=page-fit`}
                  title={`${label} PDF preview`}
                  tabIndex={-1}
                  className="pointer-events-none size-full"
                />
              )}
            </div>
            <span className="flex items-center justify-between px-1 pb-0.5 pt-2 text-xs font-semibold">
              Open {label.toLowerCase()} <ExternalLink className="size-3.5" />
            </span>
          </a>,
          document.body,
        )}
    </>
  );
}
