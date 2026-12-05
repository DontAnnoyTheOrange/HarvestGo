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
    <div className="p-6">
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
      className={`m-auto w-full ${className} rounded-2xl border-2 border-leaf-100 bg-white p-0 text-leaf-900 backdrop:bg-black/50`}
    >
      {content}
    </dialog>
  );
}

export const inputClass =
  'mt-1 block w-full rounded-lg border-2 border-leaf-100 bg-white px-3 py-2 text-base focus:border-leaf-600 focus:outline-none focus:ring-2 focus:ring-leaf-600/30 aria-[invalid=true]:border-red-600';
export const primaryButton =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-leaf-700 px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-leaf-900 active:bg-leaf-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-leaf-600/40 disabled:cursor-not-allowed disabled:opacity-55';
export const secondaryButton =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-800 transition-colors duration-150 hover:bg-slate-200 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-400/35 disabled:cursor-not-allowed disabled:opacity-55';
export const destructiveButton =
  'inline-flex min-h-10 items-center justify-center rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 transition-colors duration-150 hover:bg-red-100 active:bg-red-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-500/30 disabled:cursor-not-allowed disabled:opacity-55';
