import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

const BLANK = { name: '', email: '', phone: '', subjects: '', profileId: '' }

export default function Teachers() {
  const [rows, setRows] = useState([])
  const [profiles, setProfiles] = useState([]) // teacher-role logins, for the "linked account" picker
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState(null)

  useEffect(() => { load() }, [])

  async function load() {
    const [{ data: teachers }, { data: teacherProfiles }] = await Promise.all([
      supabase.from('teachers').select('*').order('name'),
      supabase.from('profiles').select('id, full_name, teacher_id').eq('role', 'teacher').order('full_name'),
    ])
    setRows(teachers || [])
    setProfiles(teacherProfiles || [])
  }

  function openCreate() { setForm(BLANK); setEditingId(null); setOpen(true) }
  function openEdit(t) {
    setForm({
      name: t.name ?? '',
      email: t.email ?? '',
      phone: t.phone ?? '',
      subjects: (t.subjects || []).join(', '), // array -> comma string for the input
      profileId: profiles.find((p) => p.teacher_id === t.id)?.id ?? '',
    })
    setEditingId(t.id)
    setOpen(true)
  }

  // Points profiles.teacher_id at this teacher; clears whichever profile
  // used to point at it, so a teacher is only ever linked to one login.
  async function linkProfile(teacherId, profileId) {
    await supabase.from('profiles').update({ teacher_id: null }).eq('teacher_id', teacherId)
    if (profileId) {
      const { error } = await supabase.from('profiles').update({ teacher_id: teacherId }).eq('id', profileId)
      if (error) alert(error.message)
    }
  }

  async function save(e) {
    e.preventDefault()
    // Split the comma-separated subjects field back into a Postgres text[].
    const subjects = form.subjects
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const payload = { name: form.name, email: form.email, phone: form.phone, subjects }

    let teacherId = editingId
    if (editingId) {
      const { error } = await supabase.from('teachers').update(payload).eq('id', editingId)
      if (error) return alert(error.message)
    } else {
      const { data, error } = await supabase.from('teachers').insert(payload).select().single()
      if (error) return alert(error.message)
      teacherId = data.id
    }

    await linkProfile(teacherId, form.profileId || null)
    setOpen(false)
    load()
  }

  async function remove(t) {
    if (!confirm(`Padam ${t.name}? Kelas mereka akan menjadi tiada guru ditugaskan.`)) return
    const { error } = await supabase.from('teachers').delete().eq('id', t.id)
    if (error) return alert(error.message)
    load()
  }

  const columns = [
    { key: 'name', label: 'Nama' },
    { key: 'subjects', label: 'Subjek', render: (r) => (r.subjects || []).join(', ') || '—' },
    { key: 'email', label: 'E-mel' },
    { key: 'phone', label: 'Telefon' },
    {
      key: 'login',
      label: 'Login account',
      render: (r) => profiles.find((p) => p.teacher_id === r.id)?.full_name || '—',
    },
  ]

  return (
    <>
      <div className="page-head">
        <div><h1>Guru</h1><p>{rows.length} kakitangan pengajar.</p></div>
        <button className="btn btn-primary" onClick={openCreate}>+ Add teacher</button>
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          rows={rows}
          emptyTitle="Tiada guru lagi"
          emptyHint="Tambah seorang guru, kemudian tugaskan mereka ke kelas."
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
          title={editingId ? 'Edit Guru' : 'Tambah Guru'}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="teacher-form">{editingId ? 'Save changes' : 'Add teacher'}</button>
            </>
          }
        >
          <form id="teacher-form" onSubmit={save}>
            <div className="field">
              <label>Nama</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="field">
              <label>Subjek <span style={{ fontWeight: 400 }}>(dipisah dengan koma)</span></label>
              <input placeholder="Matematik, Fizik" value={form.subjects}
                onChange={(e) => setForm({ ...form, subjects: e.target.value })} />
            </div>
            <div className="field">
              <label>Login account <span style={{ fontWeight: 400 }}>(scopes their Attendance page to this teacher's classes)</span></label>
              <select value={form.profileId} onChange={(e) => setForm({ ...form, profileId: e.target.value })}>
                <option value="">— Tiada (belum ditugaskan) —</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}{p.teacher_id && p.teacher_id !== editingId ? ' (sudah ditugaskan)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-row">
              <div className="field">
                <label>E-mel</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="field">
                <label>Telefon</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
