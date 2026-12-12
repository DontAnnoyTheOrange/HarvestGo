'use client';

import { Button } from './Button';


export function Pagination({ page, totalPages, total, noun, onPage }: {
  page: number; totalPages: number; total: number; noun: string; onPage: (p: number) => void;
}) {
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p>{total} {noun}{total === 1 ? '' : 's'}</p>
      <div className="flex items-center gap-3">
        <Button onClick={() => onPage(Math.max(1, page - 1))} disabled={page <= 1} variant="secondary">Previous</Button>
        <span>Page {page} of {totalPages}</span>
        <Button onClick={() => onPage(Math.min(totalPages, page + 1))} disabled={page >= totalPages} variant="secondary">Next</Button>
      </div>
    </nav>
  );
}