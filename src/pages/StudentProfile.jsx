import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import StatusPill from '../components/StatusPill'

const RM = (n) => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2 })

// One labelled fact in the details grid. `full` spans the whole row (address).
function Detail({ label, value, full }) {
  return (
    <div className={`detail ${full ? 'detail-full' : ''}`}>
      <span className="detail-label">{label}</span>
      <span className="detail-value">{value || '—'}</span>
    </div>
  )
}

export default function StudentProfile() {
  const { id } = useParams()
  const [student, setStudent] = useState(null)
  const [classes, setClasses] = useState([])
  const [invoices, setInvoices] = useState([])

  useEffect(() => { load() }, [id])

  async function load() {
    // Student basics
    const { data: s } = await supabase.from('students').select('*').eq('id', id).single()
    setStudent(s)

    // Enrolled classes — join through enrollments to classes (and the class teacher).
    // The nested select pulls the related class row for each enrollment.
    const { data: enr } = await supabase
      .from('enrollments')
      .select('id, class:classes ( id, name, subject, level, day_of_week, start_time )')
      .eq('student_id', id)
    setClasses((enr || []).map((e) => e.class).filter(Boolean))

    // Invoices for this student
    const { data: inv } = await supabase
      .from('invoices')
      .select('*')
      .eq('student_id', id)
      .order('due_date', { ascending: false })
    setInvoices(inv || [])
  }

  if (!student) return <div className="empty">Loading student…</div>

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/students" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }}>← Students</Link>
          <h1 style={{ marginTop: 6 }}>{student.name}</h1>
          <p>
            {student.standard || (student.age ? `Age ${student.age}` : '—')} · {student.school || 'School —'}
            {student.start_date ? ` · Started ${student.start_date}` : ''}
          </p>
        </div>
      </div>

      {/* Full record — reads every column, falling back to legacy parent_* fields. */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head"><h3>Details</h3></div>
        <div className="detail-grid">
          <Detail label="Home address" value={student.address} full />
          <Detail label="Father" value={student.father_name || student.parent_name} />
          <Detail label="Father phone" value={student.father_phone || student.parent_phone} />
          <Detail label="Father email" value={student.father_email} />
          <Detail label="Mother" value={student.mother_name} />
          <Detail label="Mother phone" value={student.mother_phone} />
          <Detail label="Mother email" value={student.mother_email} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head"><h3>Enrolled classes</h3></div>
        <DataTable
          columns={[
            { key: 'name', label: 'Class' },
            { key: 'subject', label: 'Subject' },
            { key: 'level', label: 'Level' },
            { key: 'day_of_week', label: 'Day' },
            { key: 'start_time', label: 'Time' },
          ]}
          rows={classes}
          emptyTitle="Not enrolled in any class"
          emptyHint="Add an enrollment from the Enrollments page."
        />
      </div>

      <div className="card">
        <div className="card-head"><h3>Invoices</h3></div>
        <DataTable
          columns={[
            { key: 'description', label: 'Description' },
            { key: 'amount', label: 'Amount', numeric: true, render: (r) => RM(r.amount) },
            { key: 'due_date', label: 'Due' },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
          ]}
          rows={invoices}
          emptyTitle="No invoices"
          emptyHint="Create one from the Billing page."
        />
      </div>
    </>
  )
}
