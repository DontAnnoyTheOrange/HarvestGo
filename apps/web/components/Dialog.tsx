'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/**
 * A pop-up box built on the browser's own <dialog>, which already handles
 * keyboard focus, the Esc key and screen readers correctly.
 */
export function Dialog({
  title, onClose, children, className = 'max-w-md', inline = false,
}: { title: string; onClose: () => void; children: ReactNode; className?: string; inline?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (inline) return;
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, [inline]);

  const content = (
    <div className="p-4 sm:p-6">
      <h2 id={titleId} className="mb-4 text-xl font-semibold">{title}</h2>
      {children}
    </div>
  );

  if (inline) {
    return (
      <section aria-labelledby={titleId} className={`mx-auto w-full ${className} rounded-2xl border border-slate-200 bg-white text-leaf-900 shadow-sm`}>
        {content}
      </section>
    );
  }

  return (
    <dialog
      ref={ref} onClose={onClose} aria-labelledby={titleId}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] overflow-y-auto ${className} rounded-2xl border-2 border-leaf-100 bg-white p-0 text-leaf-900 backdrop:bg-black/50`}
    >
      {content}
    </dialog>
  );
}

export const inputClass =
  'mt-1 block w-full rounded-lg border-2 border-leaf-100 bg-white px-3 py-2 text-base focus:border-leaf-600 focus:outline-none focus:ring-2 focus:ring-leaf-600/30 aria-[invalid=true]:border-red-600';
const buttonBase =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-55';
export const primaryButton =
  `${buttonBase} bg-action-primary text-white enabled:hover:bg-action-primary-hover enabled:active:bg-action-primary-hover focus-visible:ring-action-primary/40`;
export const secondaryButton =
  `${buttonBase} bg-action-secondary text-slate-800 enabled:hover:bg-action-secondary-hover enabled:active:bg-action-secondary-hover focus-visible:ring-slate-400/35`;
export const destructiveButton =
  `${buttonBase} bg-action-danger text-white enabled:hover:bg-action-danger-hover enabled:active:bg-action-danger-hover focus-visible:ring-action-danger/35`;
export const outlineButton =
  `${buttonBase} border border-action-outline-border bg-white text-slate-700 enabled:hover:bg-action-outline-hover enabled:active:bg-action-outline-hover focus-visible:ring-slate-400/35`;
