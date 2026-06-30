import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import StatusPill from '../components/StatusPill'

const today = () => new Date().toISOString().slice(0, 10)

export default function Attendance() {
  const [classes, setClasses] = useState([])
  const [classId, setClassId] = useState('')
  const [date, setDate] = useState(today())
  const [students, setStudents] = useState([])
  const [marks, setMarks] = useState({}) // { studentId: 'present' | 'absent' }
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase.from('classes').select('id, name').order('name').then(({ data }) => setClasses(data || []))
  }, [])

  // When class or date changes, load that session's roster + any saved marks.
  useEffect(() => {
    if (!classId) { setStudents([]); return }
    loadSession()
  }, [classId, date])

  async function loadSession() {
    // Roster = students enrolled in this class.
    const { data: enr } = await supabase
      .from('enrollments')
      .select('student:students ( id, name )')
      .eq('class_id', classId)
    const roster = (enr || []).map((e) => e.student).filter(Boolean)
    setStudents(roster)

    // Pre-fill from any attendance already saved for this class + date.
    const { data: existing } = await supabase
      .from('attendance')
      .select('student_id, status')
      .eq('class_id', classId)
      .eq('session_date', date)

    const map = {}
    roster.forEach((s) => { map[s.id] = 'present' }) // default everyone present
    ;(existing || []).forEach((a) => { map[a.student_id] = a.status })
    setMarks(map)
  }

  function toggle(studentId) {
    setMarks((m) => ({ ...m, [studentId]: m[studentId] === 'present' ? 'absent' : 'present' }))
  }

  async function save() {
    setSaving(true)
    // Build one row per student and upsert. The unique(class_id, student_id,
    // session_date) constraint means re-saving updates the existing record.
    const rows = students.map((s) => ({
      class_id: classId,
      student_id: s.id,
      session_date: date,
      status: marks[s.id] || 'present',
    }))
    const { error } = await supabase
      .from('attendance')
      .upsert(rows, { onConflict: 'class_id,student_id,session_date' })
    setSaving(false)
    if (error) return alert(error.message)
    alert('Attendance saved.')
  }

  const presentCount = Object.values(marks).filter((v) => v === 'present').length

  return (
    <>
      <div className="page-head">
        <div><h1>Attendance</h1><p>Mark who showed up for a class session.</p></div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-body" style={{ padding: 18, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="field" style={{ marginBottom: 0, minWidth: 220 }}>
            <label>Class</label>
            <select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Select a class…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>Session date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
      </div>

      {classId && (
        <div className="card">
          <div className="card-head">
            <h3>{students.length} student{students.length === 1 ? '' : 's'} · {presentCount} present</h3>
            <button className="btn btn-primary btn-sm" onClick={save} disabled={saving || !students.length}>
              {saving ? 'Saving…' : 'Save attendance'}
            </button>
          </div>
          {students.length === 0 ? (
            <div className="empty"><strong>No students enrolled</strong>Enroll students in this class first.</div>
          ) : (
            <table>
              <thead><tr><th>Student</th><th>Status</th><th style={{ textAlign: 'right' }}>Toggle</th></tr></thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td><StatusPill status={marks[s.id] || 'present'} /></td>
                    <td>
                      <div className="row-actions">
                        <button className="btn btn-sm" onClick={() => toggle(s.id)}>
                          Mark {marks[s.id] === 'present' ? 'absent' : 'present'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  )
}
