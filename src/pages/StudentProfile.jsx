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

  if (!student) return <div className="empty">Memuatkan pelajar…</div>

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/students" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }}>← Students</Link>
          <h1 style={{ marginTop: 6 }}>{student.name}</h1>
          <p>
            {student.standard || (student.age ? `Umur ${student.age}` : '—')} · {student.school || 'Sekolah —'}
            {student.start_date ? ` · Mula ${student.start_date}` : ''}
          </p>
        </div>
      </div>

      {/* Full record — reads every column, falling back to legacy parent_* fields. */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head"><h3>Butiran</h3></div>
        <div className="detail-grid">
          <Detail label="Alamat rumah" value={student.address} full />
          <Detail label="Bapa" value={student.father_name || student.parent_name} />
          <Detail label="Telefon bapa" value={student.father_phone || student.parent_phone} />
          <Detail label="E-mel bapa" value={student.father_email} />
          <Detail label="Ibu" value={student.mother_name} />
          <Detail label="Telefon ibu" value={student.mother_phone} />
          <Detail label="E-mel ibu" value={student.mother_email} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-head"><h3>Kelas didaftari</h3></div>
        <DataTable
          columns={[
            { key: 'name', label: 'Kelas' },
            { key: 'subject', label: 'Subjek' },
            { key: 'level', label: 'Tahap' },
            { key: 'day_of_week', label: 'Hari' },
            { key: 'start_time', label: 'Masa' },
          ]}
          rows={classes}
          emptyTitle="Tidak berdaftar dalam mana-mana kelas"
          emptyHint="Tambah pendaftaran dari halaman Pendaftaran."
        />
      </div>

      <div className="card">
        <div className="card-head"><h3>Invois</h3></div>
        <DataTable
          columns={[
            { key: 'description', label: 'Keterangan' },
            { key: 'amount', label: 'Jumlah', numeric: true, render: (r) => RM(r.amount) },
            { key: 'due_date', label: 'Tarikh Cukup Tempoh' },
            { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
          ]}
          rows={invoices}
          emptyTitle="Tiada invois"
          emptyHint="Cipta satu dari halaman Bil."
        />
      </div>
    </>
  )
}
