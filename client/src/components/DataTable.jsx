import { Spinner, Empty } from './ui.jsx';

/**
 * Sortable, paginated table.
 * columns: [{ key, label, sortable?, align?, render?(row) }]
 * Sorting/paging are server-side: onSort(key) and onPage(page) update the query.
 */
export default function DataTable({ columns, rows, loading, sort, order, onSort, meta, onPage, onRowClick, empty = 'Nothing to show.' }) {
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;
  return (
    <div className="table-wrap">
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort === c.key;
                return (
                  <th
                    key={c.key}
                    className={`${c.align === 'right' ? 'right' : ''} ${c.sortable ? 'sortable' : ''}`}
                    onClick={c.sortable && onSort ? () => onSort(c.key) : undefined}
                    aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    {c.label}
                    {c.sortable && <span className="sort-ind">{active ? (order === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r._id} className={onRowClick ? 'clickable' : ''} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {columns.map((c) => (
                  <td key={c.key} className={c.align === 'right' ? 'right' : ''}>
                    {c.render ? c.render(r) : r[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {loading && <Spinner />}
      {!loading && rows?.length === 0 && <Empty>{empty}</Empty>}
      {meta && meta.total > meta.limit && (
        <div className="pager">
          <span className="muted">{meta.total} records</span>
          <div className="row gap">
            <button className="btn btn-sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Previous</button>
            <span>Page {meta.page} / {pages}</span>
            <button className="btn btn-sm" disabled={meta.page >= pages} onClick={() => onPage(meta.page + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Small hook-free helper for list pages: builds the query + sort handlers from a state object. */
export const sortHandlers = (q, setQ) => ({
  sort: q.sort,
  order: q.order,
  onSort: (key) => setQ((s) => ({ ...s, page: 1, sort: key, order: s.sort === key && s.order === 'asc' ? 'desc' : 'asc' })),
  onPage: (page) => setQ((s) => ({ ...s, page })),
});
