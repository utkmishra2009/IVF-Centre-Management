import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Search, X } from 'lucide-react';
import { EmptyState, SkeletonRows } from '../ui/Misc';
import { downloadText, toCsv } from '../../utils/csv';
import { useSession } from '../../store/session';

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Plain label for mobile cards and CSV. */
  label?: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  csv?: (row: T) => string | number;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  hideOnMobile?: boolean;
}

export interface SelectFilter<T> {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  test: (row: T, value: string) => boolean;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchText,
  searchPlaceholder = 'Search…',
  filters = [],
  initialFilters = {},
  initialSearch = '',
  onRowClick,
  pageSize = 12,
  exportName,
  toolbar,
  emptyTitle = 'No records found',
  emptyText,
  maxHeight,
  tourId = 'table',
}: {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  filters?: SelectFilter<T>[];
  initialFilters?: Record<string, string>;
  initialSearch?: string;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  exportName?: string;
  toolbar?: ReactNode;
  emptyTitle?: string;
  emptyText?: ReactNode;
  maxHeight?: number;
  tourId?: string;
}) {
  const canExport = useSession().can('data.export');
  const [q, setQ] = useState(initialSearch);
  const [active, setActive] = useState<Record<string, string>>(initialFilters);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  // keep in sync when the URL drives new filters (e.g. dashboard drill-down)
  const initKey = JSON.stringify(initialFilters) + initialSearch;
  useEffect(() => {
    setActive(initialFilters);
    setQ(initialSearch);
    setPage(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initKey]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (needle && searchText && !searchText(r).toLowerCase().includes(needle)) return false;
      for (const f of filters) {
        const v = active[f.key];
        if (v && !f.test(r, v)) return false;
      }
      return true;
    });
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.sortValue) {
        const sv = col.sortValue;
        out = [...out].sort((a, b) => {
          const x = sv(a);
          const y = sv(b);
          return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
        });
      }
    }
    return out;
  }, [rows, q, active, sort, filters, columns, searchText]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const exportCsv = () => {
    const cols = columns.filter((c) => c.csv || c.sortValue);
    const csv = toCsv(
      cols.map((c) => c.label ?? String(c.key)),
      filtered.map((r) => cols.map((c) => (c.csv ? c.csv(r) : c.sortValue!(r)))),
    );
    downloadText(`${exportName ?? 'export'}-DEMO.csv`, csv);
  };

  const activeChips = filters.filter((f) => active[f.key]);

  return (
    <div className="dt" data-tour={tourId}>
      <div className="toolbar">
        {searchText && (
          <div className="search-input">
            <Search aria-hidden />
            <input
              className="input"
              type="search"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
          </div>
        )}
        {filters.map((f) => (
          <select
            key={f.key}
            className="select select--sm"
            style={{ width: 'auto', minWidth: 130, height: 34 }}
            value={active[f.key] ?? ''}
            onChange={(e) => {
              setActive((a) => ({ ...a, [f.key]: e.target.value }));
              setPage(0);
            }}
            aria-label={f.label}
          >
            <option value="">{f.label}: All</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ))}
        <span className="toolbar__spacer" />
        {toolbar}
        {exportName && canExport && (
          <button type="button" className="btn btn--sm" onClick={exportCsv} disabled={!filtered.length}>
            <Download aria-hidden /> CSV
          </button>
        )}
      </div>
      {activeChips.length > 0 && (
        <div className="toolbar" aria-label="Active filters">
          {activeChips.map((f) => (
            <button
              key={f.key}
              type="button"
              className="badge badge--teal"
              style={{ border: 0, cursor: 'pointer' }}
              onClick={() => setActive((a) => ({ ...a, [f.key]: '' }))}
            >
              {f.label}: {f.options.find((o) => o.value === active[f.key])?.label ?? active[f.key]} <X size={12} aria-label="Remove filter" />
            </button>
          ))}
        </div>
      )}

      <div className="dt__scroll" style={maxHeight ? ({ ['--dt-max-h' as string]: `${maxHeight}px` } as React.CSSProperties) : undefined}>
        {!rows ? (
          <SkeletonRows />
        ) : filtered.length === 0 ? (
          <EmptyState title={emptyTitle}>{emptyText ?? 'Try clearing the search or filters.'}</EmptyState>
        ) : (
          <table className="table">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} style={{ width: c.width, textAlign: c.align }} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                    {c.sortValue ? (
                      <button
                        type="button"
                        onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}
                      >
                        {c.header}
                        {sort?.key === c.key ? sort.dir === 1 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden /> : <ArrowUpDown aria-hidden />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r, ri) => (
                <tr
                  key={rowKey(r)}
                  data-tour={`row-${rowKey(r)}${ri === 0 ? ' row-first' : ''}`}
                  className={onRowClick ? 'is-clickable' : undefined}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onRowClick(r);
                          }
                        }
                      : undefined
                  }
                >
                  {columns.map((c) => (
                    <td key={c.key} data-label={c.label ?? (typeof c.header === 'string' ? c.header : '')} style={{ textAlign: c.align }} className={c.hideOnMobile ? 'hide-mobile' : undefined}>
                      {c.render(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rows && filtered.length > 0 && (
        <div className="dt__foot">
          <span>
            Showing {safePage * pageSize + 1}–{Math.min(filtered.length, (safePage + 1) * pageSize)} of {filtered.length}
            {filtered.length !== rows.length && <> (filtered from {rows.length})</>}
          </span>
          {pages > 1 && (
            <div className="dt__pager">
              <button type="button" className="btn btn--sm btn--icon" onClick={() => setPage(safePage - 1)} disabled={safePage === 0} aria-label="Previous page">
                <ChevronLeft />
              </button>
              <span>
                Page {safePage + 1} / {pages}
              </span>
              <button type="button" className="btn btn--sm btn--icon" onClick={() => setPage(safePage + 1)} disabled={safePage >= pages - 1} aria-label="Next page">
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
