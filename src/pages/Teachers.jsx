import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { parseTeacherApplication } from '../lib/parseTeacherApplication'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

const BLANK = { name: '', email: '', phone: '', profileId: '', subjectRows: [{ subject: '', rate: '' }] }

export default function Teachers() {
  const [rows, setRows] = useState([])
  const [profiles, setProfiles] = useState([]) // teacher-role logins, for the "linked account" picker
  const [rates, setRates] = useState([]) // every teacher_subject_rates row (admin sees all; a teacher login only their own)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState(null)

  // Add-teacher modal has two tabs: manual entry vs paste-from-e-mail.
  const [tab, setTab] = useState('manual')       // 'manual' | 'paste'
  const [pasteText, setPasteText] = useState('')
  const [detected, setDetected] = useState(null) // { count, notes } after a parse

  useEffect(() => { load() }, [])

  async function load() {
    const [{ data: teachers }, { data: teacherProfiles }, { data: teacherRates }] = await Promise.all([
      supabase.from('teachers').select('*').order('name'),
      supabase.from('profiles').select('id, full_name, teacher_id').eq('role', 'teacher').order('full_name'),
      supabase.from('teacher_subject_rates').select('teacher_id, subject, rate_per_hour'),
    ])
    setRows(teachers || [])
    setProfiles(teacherProfiles || [])
    setRates(teacherRates || [])
  }

  function openCreate() {
    setForm(BLANK)
    setEditingId(null)
    setTab('manual')
    setPasteText('')
    setDetected(null)
    setOpen(true)
  }

  // Parse the pasted application e-mail, fill the form (including subject
  // rows, rate left blank for the admin to fill in), then switch to the
  // manual tab so the admin can eyeball the result before saving.
  function detectFromPaste() {
    const { fields, subjects, matched, notes } = parseTeacherApplication(pasteText)
    if (matched === 0) {
      return alert('Tiada butiran dikesan dalam teks itu. Tampal keseluruhan e-mel permohonan.')
    }
    setForm({
      ...BLANK,
      name: fields.name,
      email: fields.email,
      phone: fields.phone,
      subjectRows: subjects.length ? subjects.map((s) => ({ subject: s, rate: '' })) : BLANK.subjectRows,
    })
    setDetected({ count: matched, notes })
    setTab('manual')
  }

  function openEdit(t) {
    const rateBySubject = Object.fromEntries(
      rates.filter((r) => r.teacher_id === t.id).map((r) => [r.subject, r.rate_per_hour])
    )
    const subjects = t.subjects?.length ? t.subjects : ['']
    setForm({
      name: t.name ?? '',
      email: t.email ?? '',
      phone: t.phone ?? '',
      profileId: profiles.find((p) => p.teacher_id === t.id)?.id ?? '',
      subjectRows: subjects.map((s) => ({ subject: s, rate: rateBySubject[s] != null ? String(rateBySubject[s]) : '' })),
    })
    setEditingId(t.id)
    setOpen(true)
  }

  function addSubjectRow() {
    setForm((f) => ({ ...f, subjectRows: [...f.subjectRows, { subject: '', rate: '' }] }))
  }
  function removeSubjectRow(i) {
    setForm((f) => ({ ...f, subjectRows: f.subjectRows.filter((_, idx) => idx !== i) }))
  }
  function updateSubjectRow(i, patch) {
    setForm((f) => ({ ...f, subjectRows: f.subjectRows.map((row, idx) => (idx === i ? { ...row, ...patch } : row)) }))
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
    const subjectRows = form.subjectRows.filter((r) => r.subject.trim())
    const subjects = subjectRows.map((r) => r.subject.trim())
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
    await saveRates(teacherId, subjectRows)
    setOpen(false)
    load()
  }

  // Replace-on-save: clear this teacher's rates, then re-insert whichever
  // rows currently have both a subject and a rate. A subject left with an
  // empty rate simply doesn't get a row — Kelas Bulanan treats that as "not
  // agreed yet" rather than guessing a number.
  async function saveRates(teacherId, subjectRows) {
    const { error: deleteError } = await supabase.from('teacher_subject_rates').delete().eq('teacher_id', teacherId)
    if (deleteError) return alert(deleteError.message)

    const toInsert = subjectRows
      .filter((r) => r.rate !== '' && !Number.isNaN(Number(r.rate)))
      .map((r) => ({ teacher_id: teacherId, subject: r.subject.trim(), rate_per_hour: Number(r.rate) }))
    if (!toInsert.length) return

    const { error } = await supabase.from('teacher_subject_rates').insert(toInsert)
    if (error) alert(error.message)
  }

  async function remove(t) {
    if (!confirm(`Padam ${t.name}? Kelas mereka akan menjadi tiada guru ditugaskan.`)) return
    const { error } = await supabase.from('teachers').delete().eq('id', t.id)
    if (error) return alert(error.message)
    load()
  }

  const columns = [
    { key: 'name', label: 'Nama' },
    {
      key: 'subjects',
      label: 'Subjek',
      render: (r) => {
        const subjects = r.subjects || []
        if (!subjects.length) return '—'
        const rateBySubject = Object.fromEntries(
          rates.filter((x) => x.teacher_id === r.id).map((x) => [x.subject, x.rate_per_hour])
        )
        return (
          <div className="chip-row">
            {subjects.map((s) => {
              const rate = rateBySubject[s]
              return (
                <span className={`chip${rate == null ? ' chip-unrated' : ''}`} key={s}>
                  {s}
                  <span className="chip-rate">{rate != null ? `RM${rate}/j` : 'belum ditetapkan'}</span>
                </span>
              )
            })}
          </div>
        )
      },
    },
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
            tab === 'paste' ? (
              <>
                <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
                <button className="btn btn-primary" onClick={detectFromPaste}>Detect details →</button>
              </>
            ) : (
              <>
                <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
                <button className="btn btn-primary" form="teacher-form">{editingId ? 'Save changes' : 'Add teacher'}</button>
              </>
            )
          }
        >
          {/* Tab switcher only when adding a new teacher. */}
          {!editingId && (
            <div className="seg">
              <button className={tab === 'manual' ? 'on' : ''} onClick={() => setTab('manual')}>Masukan Manual</button>
              <button className={tab === 'paste' ? 'on' : ''} onClick={() => setTab('paste')}>Tampal dari E-mel</button>
            </div>
          )}

          {/* PASTE TAB (teacher application e-mail) */}
          {tab === 'paste' && (
            <div>
              <p className="paste-note" style={{ marginTop: 0 }}>
                Tampal keseluruhan e-mel permohonan jawatan. Kami akan mengesan butiran guru secara
                automatik — anda boleh semak dan edit sebelum menyimpan.
              </p>
              <textarea
                rows="12"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Permohonan Jawatan Baharu\nNama Penuh\t...\nE-mel\t...\nNo. Telefon\t...\nSubjek/Kemahiran\t...'}
              />
            </div>
          )}

          {/* MANUAL TAB (also where a detected paste lands for review) */}
          {tab === 'manual' && (
          <form id="teacher-form" onSubmit={save}>
            {detected && (
              <div className="paste-banner">
                {detected.count} medan dikesan. Sila semak di bawah, kemudian simpan.
                {detected.notes.length > 0 && (
                  <div style={{ marginTop: 6, fontWeight: 400 }}>
                    Maklumat tambahan dijumpai (tidak disimpan pada rekod guru):{' '}
                    {detected.notes.map((n) => `${n.label}: ${n.value}`).join(' · ')}
                  </div>
                )}
              </div>
            )}
            <div className="field">
              <label>Nama</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="field">
              <label>Subjek &amp; kadar sejam <span style={{ fontWeight: 400 }}>(kosongkan kadar jika belum dipersetujui)</span></label>
              {form.subjectRows.map((row, i) => (
                <div className="field-row" key={i} style={{ marginBottom: 8 }}>
                  <input
                    placeholder="Matematik"
                    value={row.subject}
                    onChange={(e) => updateSubjectRow(i, { subject: e.target.value })}
                  />
                  <input
                    type="number" step="0.01" min="0" placeholder="RM/jam"
                    style={{ maxWidth: 110 }}
                    value={row.rate}
                    onChange={(e) => updateSubjectRow(i, { rate: e.target.value })}
                  />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeSubjectRow(i)} aria-label="Buang subjek">✕</button>
                </div>
              ))}
              <button type="button" className="btn btn-sm" onClick={addSubjectRow}>+ Subjek</button>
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
          )}
        </Modal>
      )}
    </>
  )
}
