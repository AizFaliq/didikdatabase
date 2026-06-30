// One dashboard stat. `accent` tints the left rule (default / paid / unpaid).
export default function StatCard({ label, value, sub, accent }) {
  return (
    <div className={`stat ${accent ? 'accent-' + accent : ''}`}>
      <div className="label">{label}</div>
      <div className="value tnum">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  )
}
