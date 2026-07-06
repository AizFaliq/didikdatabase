// Tiny table wrapper. `columns` = [{ key, label, render? }].
// Keeps every list page consistent without a heavy table library.
export default function DataTable({ columns, rows, actions, emptyTitle, emptyHint }) {
  if (!rows?.length) {
    return (
      <div className="empty">
        <strong>{emptyTitle || 'Tiada apa-apa di sini lagi'}</strong>
        {emptyHint || 'Tambah rekod pertama anda untuk bermula.'}
      </div>
    )
  }
  return (
    <table>
      <thead>
        <tr>
          {columns.map((c) => <th key={c.key}>{c.label}</th>)}
          {actions && <th style={{ textAlign: 'right' }}>Actions</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            {columns.map((c) => (
              <td key={c.key} className={c.numeric ? 'tnum' : ''}>
                {c.render ? c.render(row) : row[c.key]}
              </td>
            ))}
            {actions && <td><div className="row-actions">{actions(row)}</div></td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
