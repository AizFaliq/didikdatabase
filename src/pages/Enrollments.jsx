import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

export default function Enrollments() {
  const [rows, setRows] = useState([])
  const [students, setStudents] = useState([])
  const [classes, setClasses] = useState([])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ student_id: '', class_id: '' })

  useEffect(() => { load() }, [])

  async function load() {
    // Pull each enrollment with the related student + class names in one query.
    const { data } = await supabase
      .from('enrollments')
      .select('id, enrolled_at, student:students ( name ), class:classes ( name, subject )')
      .order('enrolled_at', { ascending: false })
    setRows(data || [])

    // Options for the two dropdowns.
    const [{ data: s }, { data: c }] = await Promise.all([
      supabase.from('students').select('id, name').order('name'),
      supabase.from('classes').select('id, name').order('name'),
    ])
    setStudents(s || [])
    setClasses(c || [])
  }

  function openCreate() { setForm({ student_id: '', class_id: '' }); setOpen(true) }

  async function save(e) {
    e.preventDefault()
    const { error } = await supabase.from('enrollments').insert(form)
    // The unique(student_id, class_id) constraint blocks duplicates (error 23505).
    if (error) return alert(error.code === '23505' ? 'That student is already in this class.' : error.message)
    setOpen(false)
    load()
  }

  async function remove(row) {
    if (!confirm('Remove this enrollment?')) return
    await supabase.from('enrollments').delete().eq('id', row.id)
    load()
  }

  const columns = [
    { key: 'student', label: 'Student', render: (r) => r.student?.name || '—' },
    { key: 'class', label: 'Class', render: (r) => r.class?.name || '—' },
    { key: 'subject', label: 'Subject', render: (r) => r.class?.subject || '—' },
    { key: 'enrolled_at', label: 'Enrolled', render: (r) => new Date(r.enrolled_at).toLocaleDateString() },
  ]

  return (
    <>
      <div className="page-head">
        <div><h1>Enrollments</h1><p>{rows.length} student–class link{rows.length === 1 ? '' : 's'}.</p></div>
        <button className="btn btn-primary" onClick={openCreate}>+ Enroll student</button>
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          rows={rows}
          emptyTitle="No enrollments yet"
          emptyHint="Link a student to a class to get started."
          actions={(r) => <button className="btn btn-ghost btn-sm btn-danger" onClick={() => remove(r)}>Remove</button>}
        />
      </div>

      {open && (
        <Modal
          title="Enroll student"
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="enroll-form">Enroll</button>
            </>
          }
        >
          <form id="enroll-form" onSubmit={save}>
            <div className="field">
              <label>Student</label>
              <select required value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })}>
                <option value="">Select a student…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Class</label>
              <select required value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })}>
                <option value="">Select a class…</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
