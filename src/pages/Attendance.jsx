import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import StatusPill from '../components/StatusPill'

// Sentinel for "covered by someone outside the system" (paid in cash, not a
// teacher record) — kept distinct from '' (nothing picked yet) and from a
// real teacher id.
const EXTERNAL_REPLACEMENT = '__external__'

const today = () => new Date().toISOString().slice(0, 10)
const dayName = (isoDate) => new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
const prettyDate = (isoDate) => new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-GB', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
})

export default function Attendance() {
  const [classes, setClasses] = useState([])
  const [teachers, setTeachers] = useState([]) // every teacher, for the replacement picker
  const [classId, setClassId] = useState('')
  const [date, setDate] = useState(today())
  const [students, setStudents] = useState([])
  const [marks, setMarks] = useState({}) // { studentId: 'present' | 'absent' }
  const [saving, setSaving] = useState(false)
  // True right after a successful save; hides the action buttons in favour
  // of a confirmation note. Reset by any further change so re-saving is
  // possible again — this isn't a permanent lock like a cancelled session.
  const [saved, setSaved] = useState(false)
  const dateInputRef = useRef(null)

  const [teacherStatus, setTeacherStatus] = useState('present')
  const [replacementTeacherId, setReplacementTeacherId] = useState('')
  const [replacementNote, setReplacementNote] = useState('')

  const [cancelledMap, setCancelledMap] = useState({}) // { [classId]: reason } for the current date
  const [showCancelForm, setShowCancelForm] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelSaving, setCancelSaving] = useState(false)

  useEffect(() => {
    supabase
      .from('classes')
      .select('id, name, subject, day_of_week, start_time, end_time, teacher:teachers ( id, name )')
      .order('start_time')
      .then(({ data }) => setClasses(data || []))
    supabase.from('teachers').select('id, name').order('name')
      .then(({ data }) => setTeachers(data || []))
  }, [])

  // Only the classes actually scheduled on the picked date's weekday.
  const classesToday = useMemo(() => {
    const wanted = dayName(date)
    return classes.filter((c) => c.day_of_week === wanted)
  }, [classes, date])

  // Changing the date invalidates the previous pick — that class may not run today.
  function changeDate(next) {
    setDate(next)
    setClassId('')
    setStudents([])
  }

  // Which classes on this date are cancelled, so the picker can flag them
  // and the selected-class card can hide attendance marking accordingly.
  useEffect(() => { loadCancellations() }, [date])

  async function loadCancellations() {
    const { data } = await supabase
      .from('class_cancellations')
      .select('class_id, reason')
      .eq('session_date', date)
    const map = {}
    ;(data || []).forEach((c) => { map[c.class_id] = c.reason || '' })
    setCancelledMap(map)
  }

  // Closing the cancel-reason form when the underlying session changes
  // avoids submitting a reason against the wrong class/date.
  useEffect(() => { setShowCancelForm(false) }, [classId, date])

  // For "today", auto-pick the class in session right now (or the next/most
  // recent one) so opening the page drops the admin straight into a roster —
  // no need to hunt for the right class card first. Past dates stay manual,
  // since "current time" has no meaning for them.
  useEffect(() => {
    if (date !== today() || classId || classesToday.length === 0) return
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes()
    const toMin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m }
    const ongoing = classesToday.find((c) => {
      const s = toMin(c.start_time), e = toMin(c.end_time)
      return s !== null && e !== null && nowMin >= s && nowMin <= e
    })
    const upcoming = classesToday
      .filter((c) => toMin(c.start_time) !== null && toMin(c.start_time) > nowMin)
      .sort((a, b) => toMin(a.start_time) - toMin(b.start_time))[0]
    setClassId((ongoing || upcoming || classesToday[classesToday.length - 1]).id)
  }, [classesToday, date, classId])

  // When class or date changes, load that session's roster + any saved marks.
  useEffect(() => {
    if (!classId) { setStudents([]); return }
    loadSession()
  }, [classId, date])

  async function loadSession() {
    setSaved(false)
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

    // Pre-fill the teacher's status for this class + date, defaulting to present.
    const { data: ta } = await supabase
      .from('teacher_attendance')
      .select('status, replacement_teacher_id, replacement_note')
      .eq('class_id', classId)
      .eq('session_date', date)
      .maybeSingle()
    setTeacherStatus(ta?.status || 'present')
    setReplacementTeacherId(ta?.replacement_teacher_id || (ta?.replacement_note ? EXTERNAL_REPLACEMENT : ''))
    setReplacementNote(ta?.replacement_note || '')
  }

  function toggle(studentId) {
    setMarks((m) => ({ ...m, [studentId]: m[studentId] === 'present' ? 'absent' : 'present' }))
    setSaved(false)
  }

  function toggleTeacher() {
    setTeacherStatus((s) => (s === 'present' ? 'absent' : 'present'))
    setSaved(false)
  }

  function openCancelForm() {
    setCancelReason(cancelledMap[classId] || '')
    setShowCancelForm(true)
  }

  async function confirmCancel() {
    setCancelSaving(true)
    const { error } = await supabase
      .from('class_cancellations')
      .upsert([{ class_id: classId, session_date: date, reason: cancelReason.trim() || null }], { onConflict: 'class_id,session_date' })
    setCancelSaving(false)
    if (error) return alert(error.message)
    setShowCancelForm(false)
    loadCancellations()
  }

  async function reopenSession() {
    if (!confirm('Buka semula sesi ini? Kehadiran boleh ditanda semula.')) return
    const { error } = await supabase
      .from('class_cancellations')
      .delete()
      .eq('class_id', classId)
      .eq('session_date', date)
    if (error) return alert(error.message)
    loadCancellations()
  }

  async function save() {
    if (!confirm('Sahkan simpan kehadiran untuk sesi ini?')) return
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

    const isExternal = replacementTeacherId === EXTERNAL_REPLACEMENT
    const { error: teacherError } = await supabase
      .from('teacher_attendance')
      .upsert([{
        class_id: classId,
        session_date: date,
        status: teacherStatus,
        replacement_teacher_id: teacherStatus === 'absent' && !isExternal ? (replacementTeacherId || null) : null,
        replacement_note: teacherStatus === 'absent' && isExternal ? (replacementNote.trim() || null) : null,
      }], { onConflict: 'class_id,session_date' })

    setSaving(false)
    if (error || teacherError) return alert((error || teacherError).message)
    setSaved(true)
  }

  const presentCount = Object.values(marks).filter((v) => v === 'present').length
  const selectedClass = classesToday.find((c) => c.id === classId)
  const isToday = date === today()
  const isCancelled = classId in cancelledMap

  function isOngoing(c) {
    if (!isToday) return false
    const toMin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m }
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes()
    const s = toMin(c.start_time), e = toMin(c.end_time)
    return s !== null && e !== null && nowMin >= s && nowMin <= e
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Kehadiran</h1><p>Pilih tarikh, pilih kelas, tanda siapa yang hadir.</p></div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-body" style={{ padding: 18 }}>
          <div className="date-nav">
            <strong>{prettyDate(date)}</strong>
            {!isToday && (
              <button className="btn btn-sm" onClick={() => changeDate(today())}>Today</button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-icon"
              title="Pilih tarikh"
              onClick={() => dateInputRef.current?.showPicker?.() ?? dateInputRef.current?.focus()}
            >
              📅 Pick date
            </button>
            <input
              ref={dateInputRef}
              type="date"
              value={date}
              max={today()}
              onChange={(e) => changeDate(e.target.value)}
              className="date-nav-input"
            />
          </div>

          <div className="class-picker">
            {classesToday.length === 0 ? (
              <div className="empty" style={{ padding: '18px 0' }}>
                <strong>Tiada kelas dijadualkan</strong>Tiada kelas berjalan pada hari ini.
              </div>
            ) : (
              classesToday.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`class-chip${c.id === classId ? ' active' : ''}`}
                  onClick={() => setClassId(c.id)}
                >
                  <span className="name">
                    {c.name}
                    {isOngoing(c) && <span className="now-tag">Sekarang</span>}
                    {c.id in cancelledMap && <span className="cancel-tag">Dibatalkan</span>}
                  </span>
                  <span className="meta">
                    {c.subject || '—'} · {c.start_time?.slice(0, 5) || ''}{c.end_time ? `–${c.end_time.slice(0, 5)}` : ''} · {c.teacher?.name || 'Tiada guru'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {selectedClass && (
        <div className="card">
          <div className="card-head">
            <h3>
              {selectedClass.name}
              {isCancelled ? ' · Dibatalkan' : ` · ${students.length} pelajar · ${presentCount} present`}
            </h3>
            {isCancelled ? (
              <button className="btn btn-sm" onClick={reopenSession}>Reopen session</button>
            ) : saved ? (
              <span className="pill pill-paid">Kehadiran disimpan</span>
            ) : (
              <div className="row-actions">
                <button className="btn btn-sm btn-danger" onClick={openCancelForm}>Cancel session</button>
                <button className="btn btn-primary btn-sm" onClick={save} disabled={saving || !students.length}>
                  {saving ? 'Saving…' : 'Save attendance'}
                </button>
              </div>
            )}
          </div>

          {showCancelForm && !isCancelled && (
            <div className="cancel-form">
              <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 200 }}>
                <label>Sebab (cuti, guru tiada, dll.)</label>
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="cth. Cuti umum"
                  autoFocus
                />
              </div>
              <button className="btn btn-sm" onClick={() => setShowCancelForm(false)}>Never mind</button>
              <button className="btn btn-primary btn-sm" onClick={confirmCancel} disabled={cancelSaving}>
                {cancelSaving ? 'Cancelling…' : 'Confirm cancellation'}
              </button>
            </div>
          )}

          {isCancelled ? (
            <div className="empty">
              <strong>Sesi ini dibatalkan</strong>
              {cancelledMap[classId] || 'Tiada sebab diberikan.'}
            </div>
          ) : (
            <>
              <div className="teacher-row">
                <div>
                  <div className="detail-label">Guru</div>
                  <div className="detail-value">{selectedClass.teacher?.name || 'Tiada guru ditugaskan'}</div>
                </div>
                <StatusPill status={teacherStatus} />
                <button className="btn btn-sm" onClick={toggleTeacher}>
                  Mark {teacherStatus === 'present' ? 'absent' : 'present'}
                </button>
                {teacherStatus === 'absent' && (
                  <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 200 }}>
                    <label>Guru ganti</label>
                    <select value={replacementTeacherId} onChange={(e) => { setReplacementTeacherId(e.target.value); setSaved(false) }}>
                      <option value="">Pilih guru ganti…</option>
                      {teachers.filter((t) => t.id !== selectedClass?.teacher?.id).map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                      <option value={EXTERNAL_REPLACEMENT}>Lain (bukan guru pusat / dibayar tunai)</option>
                    </select>
                  </div>
                )}
                {teacherStatus === 'absent' && replacementTeacherId === EXTERNAL_REPLACEMENT && (
                  <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 200 }}>
                    <label>Nama (pilihan)</label>
                    <input
                      value={replacementNote}
                      onChange={(e) => { setReplacementNote(e.target.value); setSaved(false) }}
                      placeholder="cth. Ahmad (ibu bapa)"
                    />
                  </div>
                )}
              </div>

              {students.length === 0 ? (
                <div className="empty"><strong>Tiada pelajar berdaftar</strong>Daftarkan pelajar dalam kelas ini dahulu.</div>
              ) : (
                <table>
                  <thead><tr><th>Pelajar</th><th>Status</th><th style={{ textAlign: 'right' }}>Toggle</th></tr></thead>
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
            </>
          )}
        </div>
      )}
    </>
  )
}
