import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

// All fields, including the columns added in the Option B migration.
const BLANK = {
  name: '', age: '', standard: '', school: '', address: '', start_date: '',
  father_name: '', father_phone: '', father_email: '',
  mother_name: '', mother_phone: '', mother_email: '',
}

// Shows a parent's name with the phone number underneath (or a dash if empty).
function ParentCell({ name, phone }) {
  if (!name && !phone) return '—'
  return (
    <div>
      <div>{name || '—'}</div>
      {phone && <div style={{ color: 'var(--ink-soft)', fontSize: 12.5 }} className="tnum">{phone}</div>}
    </div>
  )
}

export default function Students() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState(null)

  useEffect(() => { load() }, [])

  // READ — select('*') returns the new columns too, so nothing to change here.
  async function load() {
    setLoading(true)
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) alert(error.message)
    setRows(data || [])
    setLoading(false)
  }

  function openCreate() {
    setForm(BLANK)
    setEditingId(null)
    setOpen(true)
  }

  // Pre-fill from the row. Fall back to the legacy parent_* fields for older
  // records that were added before the father/mother columns existed.
  function openEdit(s) {
    setForm({
      name: s.name ?? '',
      age: s.age ?? '',
      standard: s.standard ?? '',
      school: s.school ?? '',
      address: s.address ?? '',
      start_date: s.start_date ?? '',
      father_name: s.father_name ?? s.parent_name ?? '',
      father_phone: s.father_phone ?? s.parent_phone ?? '',
      father_email: s.father_email ?? '',
      mother_name: s.mother_name ?? '',
      mother_phone: s.mother_phone ?? '',
      mother_email: s.mother_email ?? '',
    })
    setEditingId(s.id)
    setOpen(true)
  }

  // CREATE or UPDATE. We also mirror the father's details into the legacy
  // parent_name / parent_phone columns so any other view still shows a contact.
  async function save(e) {
    e.preventDefault()
    const payload = {
      name: form.name,
      age: form.age ? Number(form.age) : null,
      standard: form.standard || null,
      school: form.school || null,
      address: form.address || null,
      start_date: form.start_date || null,
      father_name: form.father_name || null,
      father_phone: form.father_phone || null,
      father_email: form.father_email || null,
      mother_name: form.mother_name || null,
      mother_phone: form.mother_phone || null,
      mother_email: form.mother_email || null,
      parent_name: form.father_name || form.mother_name || null,
      parent_phone: form.father_phone || form.mother_phone || null,
    }

    const { error } = editingId
      ? await supabase.from('students').update(payload).eq('id', editingId)
      : await supabase.from('students').insert(payload)

    if (error) return alert(error.message)
    setOpen(false)
    load()
  }

  async function remove(student) {
    if (!confirm(`Delete ${student.name}? This also removes their enrollments and invoices.`)) return
    const { error } = await supabase.from('students').delete().eq('id', student.id)
    if (error) return alert(error.message)
    load()
  }

  const columns = [
    { key: 'name', label: 'Name', render: (r) => <Link to={`/students/${r.id}`} style={{ color: 'var(--primary)', fontWeight: 500 }}>{r.name}</Link> },
    { key: 'standard', label: 'Standard', render: (r) => r.standard || (r.age ? `Age ${r.age}` : '—') },
    { key: 'school', label: 'School', render: (r) => r.school || '—' },
    // Each parent cell shows the name with the phone underneath in muted text.
    { key: 'father', label: 'Father', render: (r) => <ParentCell name={r.father_name || r.parent_name} phone={r.father_phone || r.parent_phone} /> },
    { key: 'mother', label: 'Mother', render: (r) => <ParentCell name={r.mother_name} phone={r.mother_phone} /> },
  ]

  return (
    <>
      <div className="page-head">
        <div><h1>Students</h1><p>{rows.length} student{rows.length === 1 ? '' : 's'} on record.</p></div>
        <button className="btn btn-primary" onClick={openCreate}>+ Add student</button>
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          rows={loading ? [] : rows}
          emptyTitle={loading ? 'Loading…' : 'No students yet'}
          emptyHint={loading ? '' : 'Add your first student to begin.'}
          actions={(r) => (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}>Edit</button>
              <button className="btn btn-ghost btn-sm btn-danger" onClick={() => remove(r)}>Delete</button>
            </>
          )}
        />
      </div>

      {open && (
        <Modal
          title={editingId ? 'Edit student' : 'Add student'}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="student-form">{editingId ? 'Save changes' : 'Add student'}</button>
            </>
          }
        >
          <form id="student-form" onSubmit={save}>
            <div className="field">
              <label>Full name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Standard / Form</label>
                <input value={form.standard} placeholder="Darjah 5" onChange={(e) => setForm({ ...form, standard: e.target.value })} />
              </div>
              <div className="field">
                <label>Age</label>
                <input type="number" min="3" max="25" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>School</label>
                <input value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} />
              </div>
              <div className="field">
                <label>Start date</label>
                <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
              </div>
            </div>
            <div className="field">
              <label>Home address</label>
              <textarea rows="2" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>

            <div className="form-divider">Father</div>
            <div className="field">
              <label>Name</label>
              <input value={form.father_name} onChange={(e) => setForm({ ...form, father_name: e.target.value })} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Phone</label>
                <input value={form.father_phone} onChange={(e) => setForm({ ...form, father_phone: e.target.value })} />
              </div>
              <div className="field">
                <label>Email</label>
                <input type="email" value={form.father_email} onChange={(e) => setForm({ ...form, father_email: e.target.value })} />
              </div>
            </div>

            <div className="form-divider">Mother</div>
            <div className="field">
              <label>Name</label>
              <input value={form.mother_name} onChange={(e) => setForm({ ...form, mother_name: e.target.value })} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Phone</label>
                <input value={form.mother_phone} onChange={(e) => setForm({ ...form, mother_phone: e.target.value })} />
              </div>
              <div className="field">
                <label>Email</label>
                <input type="email" value={form.mother_email} onChange={(e) => setForm({ ...form, mother_email: e.target.value })} />
              </div>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
