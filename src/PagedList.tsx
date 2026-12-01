import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function PagedList<T>({ items, label, children }: {
  items: T[];
  label: string;
  children: (pageItems: T[]) => ReactNode;
}) {
  const pageSize = 6;
  const [page, setPage] = useState(0);
  const lastPage = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const start = currentPage * pageSize;
  const end = Math.min(start + pageSize, items.length);

  return <>
    {lastPage > 0 && <nav className="list-pager" aria-label={label + ' pages'}>
      <span role="status">{start + 1}–{end} of {items.length}</span>
      <div>
        <button type="button" className="icon-button" aria-label={'Previous ' + label + ' page'} disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18}/></button>
        <button type="button" className="icon-button" aria-label={'Next ' + label + ' page'} disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18}/></button>
      </div>
    </nav>}
    {children(items.slice(start, end))}
  </>;
}
