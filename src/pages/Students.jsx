import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { parseRegistration } from '../lib/parseRegistration'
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

  // Add-student modal has two tabs: manual entry vs paste-from-WhatsApp.
  const [tab, setTab] = useState('manual')       // 'manual' | 'paste'
  const [pasteText, setPasteText] = useState('')
  const [detected, setDetected] = useState(null) // { count, subjects } after a parse

  useEffect(() => { load() }, [])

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
    setTab('manual')
    setPasteText('')
    setDetected(null)
    setOpen(true)
  }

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

  // Parse the pasted WhatsApp text, fill the form, then switch to the manual
  // tab so the admin can eyeball the result before saving.
  function detectFromPaste() {
    const { fields, subjects, matched } = parseRegistration(pasteText)
    if (matched === 0) {
      return alert("Couldn't find any details in that text. Paste the full registration message, including the labels like \"Nama Penuh Pelajar:\".")
    }
    setForm({ ...BLANK, ...fields })
    setDetected({ count: matched, subjects })
    setTab('manual')
  }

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
      // keep legacy parent_* populated so older views still show a contact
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
    { key: 'father', label: 'Father', render: (r) => <ParentCell name={r.father_name || r.parent_name} phone={r.father_phone || r.parent_phone} /> },
    { key: 'mother', label: 'Mother', render: (r) => <ParentCell name={r.mother_name} phone={r.mother_phone} /> },
  ]

  // Footer buttons differ per tab: paste tab detects, manual tab saves.
  const footer =
    tab === 'paste' ? (
      <>
        <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn btn-primary" onClick={detectFromPaste}>Detect details →</button>
      </>
    ) : (
      <>
        <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn btn-primary" form="student-form">{editingId ? 'Save changes' : 'Add student'}</button>
      </>
    )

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
        <Modal title={editingId ? 'Edit student' : 'Add student'} onClose={() => setOpen(false)} footer={footer}>
          {/* Tab switcher only when adding a new student. */}
          {!editingId && (
            <div className="seg">
              <button className={tab === 'manual' ? 'on' : ''} onClick={() => setTab('manual')}>Manual entry</button>
              <button className={tab === 'paste' ? 'on' : ''} onClick={() => setTab('paste')}>Paste from WhatsApp</button>
            </div>
          )}

          {/* PASTE TAB */}
          {tab === 'paste' && (
            <div>
              <p className="paste-note" style={{ marginTop: 0 }}>
                Paste the full registration message from WhatsApp. We'll detect the student's
                details automatically — you can review and edit before saving.
              </p>
              <textarea
                rows="10"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'PENDAFTARAN TUISYEN 2026\n- Nama Penuh Pelajar: ...\n- Darjah: ...\n- Nama Sekolah: ...\n- Nama Bapa: ...\n- No. Tel Bapa: ...'}
              />
            </div>
          )}

          {/* MANUAL TAB (also where a detected paste lands for review) */}
          {tab === 'manual' && (
            <form id="student-form" onSubmit={save}>
              {detected && (
                <div className="paste-banner">
                  Detected {detected.count} field{detected.count === 1 ? '' : 's'}. Please review below, then save.
                  {detected.subjects.length > 0 && (
                    <div style={{ marginTop: 6, fontWeight: 400 }}>
                      Subjects found: {detected.subjects.join(', ')} — create these as classes and enrol the
                      student from the Enrollments page (subjects aren't stored on the student record).
                    </div>
                  )}
                </div>
              )}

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
          )}
        </Modal>
      )}
    </>
  )
}
