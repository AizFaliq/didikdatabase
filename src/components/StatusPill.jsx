// Shared status pill: paid/present -> green, unpaid/absent -> warm orange.
export default function StatusPill({ status }) {
  const positive = status === 'paid' || status === 'present'
  return (
    <span className={`pill ${positive ? 'pill-paid' : 'pill-unpaid'}`}>
      {status}
    </span>
  )
}
