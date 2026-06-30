import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

const BLANK = { name: '', age: '', school: '', parent_name: '', parent_phone: '' }

export default function Students() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState(null)

  useEffect(() => { load() }, [])

  // READ — newest first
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

  function openEdit(student) {
    setForm({
      name: student.name ?? '',
      age: student.age ?? '',
      school: student.school ?? '',
      parent_name: student.parent_name ?? '',
      parent_phone: student.parent_phone ?? '',
    })
    setEditingId(student.id)
    setOpen(true)
  }

  // CREATE or UPDATE depending on editingId
  async function save(e) {
    e.preventDefault()
    const payload = { ...form, age: form.age ? Number(form.age) : null }

    const { error } = editingId
      ? await supabase.from('students').update(payload).eq('id', editingId)
      : await supabase.from('students').insert(payload)

    if (error) return alert(error.message)
    setOpen(false)
    load()
  }

  // DELETE — cascades to enrollments/attendance/invoices via FK rules
  async function remove(student) {
    if (!confirm(`Delete ${student.name}? This also removes their enrollments and invoices.`)) return
    const { error } = await supabase.from('students').delete().eq('id', student.id)
    if (error) return alert(error.message)
    load()
  }

  const columns = [
    { key: 'name', label: 'Name', render: (r) => <Link to={`/students/${r.id}`} style={{ color: 'var(--primary)', fontWeight: 500 }}>{r.name}</Link> },
    { key: 'age', label: 'Age', numeric: true },
    { key: 'school', label: 'School' },
    { key: 'parent_name', label: 'Parent' },
    { key: 'parent_phone', label: 'Parent phone' },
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
              <label>Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Age</label>
                <input type="number" min="3" max="25" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
              </div>
              <div className="field">
                <label>School</label>
                <input value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} />
              </div>
            </div>
            <div className="field">
              <label>Parent name</label>
              <input value={form.parent_name} onChange={(e) => setForm({ ...form, parent_name: e.target.value })} />
            </div>
            <div className="field">
              <label>Parent phone</label>
              <input value={form.parent_phone} onChange={(e) => setForm({ ...form, parent_phone: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
