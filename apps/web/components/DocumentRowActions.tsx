'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { destructiveButton, primaryButton, secondaryButton } from './Dialog';

type Action = { label: string; onSelect: () => void; destructive?: boolean; icon: 'edit' | 'replace' | 'archive' };

function Icon({ kind }: { kind: 'edit' | 'replace' | 'archive' }) {
  const paths = {
    edit: <><path d="m15 5 4 4"/><path d="M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z"/></>,
    replace: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/><path d="M16 3v4m-2-2h4"/></>,
    archive: <><path d="M3 4h18v4H3z"/><path d="M5 8v12h14V8m-9 4h4"/></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">{paths[kind]}</svg>;
}

export function DocumentRowActions({ label, directAction, actions }: { label: string; directAction: () => void; actions: Action[] }) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const singleAction = actions.length === 1 ? actions[0] : undefined;

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(224, window.innerWidth - 24);
      const height = menuRef.current?.getBoundingClientRect().height ?? actions.length * 44;
      const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
      const top = rect.bottom + height + 8 <= window.innerHeight ? rect.bottom + 8 : Math.max(8, rect.top - height - 8);
      setPosition({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const outside = (event: PointerEvent) => {
      if (!triggerRef.current?.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); }
      if (!menuRef.current) return;
      const items = Array.from(menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'ArrowDown') { event.preventDefault(); items[(index + 1 + items.length) % items.length]?.focus(); }
      if (event.key === 'ArrowUp') { event.preventDefault(); items[(index - 1 + items.length) % items.length]?.focus(); }
      if (event.key === 'Home') { event.preventDefault(); items[0]?.focus(); }
      if (event.key === 'End') { event.preventDefault(); items.at(-1)?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, actions.length]);

  return (
    <div className="flex shrink-0 items-center justify-end gap-2 whitespace-nowrap">
      <button type="button" onClick={directAction} className={`${primaryButton} min-h-9 px-3 py-1.5`} aria-label={`View ${label}`}>View</button>
      {singleAction && <button type="button" onClick={singleAction.onSelect} className={`${singleAction.destructive ? destructiveButton : secondaryButton} min-h-9 px-3 py-1.5`} aria-label={`${singleAction.label} ${label}`}>{singleAction.label}</button>}
      {actions.length >= 2 && <>
        <button ref={triggerRef} type="button" aria-label={`More actions for ${label}`} aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((value) => !value)} className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-400/35" title="More actions">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
        </button>
        {open && typeof document !== 'undefined' && createPortal(
          <div ref={menuRef} id={menuId} role="menu" aria-label={`Actions for ${label}`} className="fixed z-[100] w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl" style={position}>
            {actions.map((action) => <button key={action.label} type="button" role="menuitem" onClick={() => { setOpen(false); action.onSelect(); }} className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf-600 ${action.destructive ? 'text-red-700 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-100'}`}>
              <Icon kind={action.icon} />{action.label}
            </button>)}
          </div>, document.body,
        )}
      </>}
    </div>
  );
}
