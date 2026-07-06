import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

// Standalone claim-text builder for teachers — no login required. The only
// data it reads is the `teacher_directory` view (name + subjects only,
// never email/phone), which is the one thing granted to the anon role for
// exactly this page. Nothing is written back to the database.

const newSession = () => ({ id: crypto.randomUUID(), date: '', startTime: '', endTime: '' })
const newSubject = () => ({ id: crypto.randomUUID(), subject: '', level: '', sessions: [newSession()] })

function formatDateMalay(iso) {
  if (!iso) return '-'
  return new Date(`${iso}T00:00:00`).toLocaleDateString('ms', { day: 'numeric', month: 'long', year: 'numeric' })
}

function formatTimeMalay(t) {
  if (!t) return '-'
  const [h, m] = t.split(':').map(Number)
  const period = h < 12 ? 'PG' : 'PTG'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, '0')} ${period}`
}

export default function TeacherPayment() {
  const [teacherList, setTeacherList] = useState([]) // [{ id, name, subjects }]
  const [teacherId, setTeacherId] = useState('')
  const [subjects, setSubjects] = useState([newSubject()])
  const [output, setOutput] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    supabase.from('teacher_directory').select('id, name, subjects')
      .then(({ data }) => setTeacherList(data || []))
  }, [])

  const selectedTeacher = teacherList.find((t) => t.id === teacherId)

  // Switching teacher invalidates any subjects picked for the old one.
  useEffect(() => { setSubjects([newSubject()]) }, [teacherId])

  function updateSubject(id, field, value) {
    setSubjects((list) => list.map((s) => (s.id === id ? { ...s, [field]: value } : s)))
  }

  function addSubject() {
    setSubjects((list) => [...list, newSubject()])
  }

  function removeSubject(id) {
    setSubjects((list) => list.filter((s) => s.id !== id))
  }

  function addSession(subjectId) {
    setSubjects((list) => list.map((s) => (s.id === subjectId ? { ...s, sessions: [...s.sessions, newSession()] } : s)))
  }

  function updateSession(subjectId, sessionId, field, value) {
    setSubjects((list) => list.map((s) => (
      s.id === subjectId
        ? { ...s, sessions: s.sessions.map((sess) => (sess.id === sessionId ? { ...sess, [field]: value } : sess)) }
        : s
    )))
  }

  function removeSession(subjectId, sessionId) {
    setSubjects((list) => list.map((s) => (
      s.id === subjectId ? { ...s, sessions: s.sessions.filter((sess) => sess.id !== sessionId) } : s
    )))
  }

  function handleSubmit(e) {
    e.preventDefault()
    setCopied(false)

    const cleanSubjects = subjects
      .map((s) => ({ ...s, sessions: s.sessions.filter((sess) => sess.date || sess.startTime || sess.endTime) }))
      .filter((s) => s.subject.trim() && s.sessions.length > 0)

    if (!selectedTeacher || cleanSubjects.length === 0) {
      alert('Sila lengkapkan nama guru dan sekurang-kurangnya satu subjek dengan tarikh & masa.')
      return
    }

    const lines = ['PEMBAYARAN GURU', '', `Nama Guru: ${selectedTeacher.name}`, '']
    let totalSessions = 0
    cleanSubjects.forEach((s, i) => {
      lines.push(`${i + 1}. ${s.subject.trim()}${s.level.trim() ? ` (${s.level.trim()})` : ''}`)
      s.sessions.forEach((sess) => {
        lines.push(`   - ${formatDateMalay(sess.date)}, ${formatTimeMalay(sess.startTime)} – ${formatTimeMalay(sess.endTime)}`)
        totalSessions++
      })
      lines.push('')
    })
    lines.push(`Jumlah sesi: ${totalSessions}`)

    setOutput(lines.join('\n').trim())
  }

  async function copyOutput() {
    await navigator.clipboard.writeText(output)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', padding: '32px 16px' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div className="page-head">
          <div>
            <Link to="/login" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }}>← Log Masuk</Link>
            <h1 style={{ marginTop: 6 }}>Pembayaran Guru</h1>
            <p>Isikan subjek dan sesi yang diajar untuk menjana teks tuntutan yang boleh disalin.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="card" style={{ marginBottom: 18 }}>
            <div className="card-body" style={{ padding: 18 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Nama guru</label>
                <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                  <option value="">Pilih nama guru…</option>
                  {teacherList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          {subjects.map((s, i) => (
            <div className="card" style={{ marginBottom: 18 }} key={s.id}>
              <div className="card-head">
                <h3>Subjek {i + 1}</h3>
                {subjects.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={() => removeSubject(s.id)}>Remove</button>
                )}
              </div>
              <div className="card-body" style={{ padding: 18 }}>
                <div className="field-row">
                  <div className="field">
                    <label>Subjek</label>
                    <select value={s.subject} onChange={(e) => updateSubject(s.id, 'subject', e.target.value)} disabled={!selectedTeacher}>
                      <option value="">{selectedTeacher ? 'Pilih subjek…' : 'Pilih guru dahulu'}</option>
                      {(selectedTeacher?.subjects || []).map((subj) => <option key={subj} value={subj}>{subj}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>Tahap</label>
                    <input value={s.level} placeholder="Tingkatan 4" onChange={(e) => updateSubject(s.id, 'level', e.target.value)} />
                  </div>
                </div>

                <div className="form-divider">Tarikh &amp; masa</div>
                {s.sessions.map((sess) => (
                  <div className="session-row" key={sess.id}>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Tarikh</label>
                      <input type="date" value={sess.date} onChange={(e) => updateSession(s.id, sess.id, 'date', e.target.value)} />
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Dari</label>
                      <input type="time" value={sess.startTime} onChange={(e) => updateSession(s.id, sess.id, 'startTime', e.target.value)} />
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label>Hingga</label>
                      <input type="time" value={sess.endTime} onChange={(e) => updateSession(s.id, sess.id, 'endTime', e.target.value)} />
                    </div>
                    {s.sessions.length > 1 && (
                      <button type="button" className="btn btn-ghost btn-sm btn-danger" onClick={() => removeSession(s.id, sess.id)}>Remove</button>
                    )}
                  </div>
                ))}
                <button type="button" className="btn btn-sm" onClick={() => addSession(s.id)}>+ Add date</button>
              </div>
            </div>
          ))}

          <button type="button" className="btn" onClick={addSubject} style={{ marginBottom: 18 }}>+ Add subject</button>

          <div className="card" style={{ marginBottom: 18 }}>
            <div className="card-body" style={{ padding: 18, display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary">Submit</button>
            </div>
          </div>
        </form>

        {output && (
          <div className="card">
            <div className="card-head">
              <h3>Teks tuntutan</h3>
              <button className="btn btn-sm" onClick={copyOutput}>{copied ? 'Copied' : 'Copy'}</button>
            </div>
            <div className="card-body" style={{ padding: 18 }}>
              <textarea readOnly rows="12" value={output} style={{ width: '100%' }} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
