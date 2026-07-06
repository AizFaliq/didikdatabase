import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

const norm = (s) => (s || '').trim().toLowerCase()

export default function Enrollments() {
  const [classes, setClasses] = useState([])
  const [classId, setClassId] = useState('')
  const [counts, setCounts] = useState({}) // { classId: enrolled count }
  const [roster, setRoster] = useState([]) // enrollment rows for the selected class
  const [allStudents, setAllStudents] = useState([])

  const [open, setOpen] = useState(false)
  const [pickStudentId, setPickStudentId] = useState('')
  const [showAll, setShowAll] = useState(false) // ignore the level filter

  useEffect(() => { load() }, [])

  async function load() {
    const [{ data: cls }, { data: enr }, { data: stu }] = await Promise.all([
      supabase.from('classes').select('id, name, subject, level, class_type').order('name'),
      supabase.from('enrollments').select('class_id'),
      supabase.from('students').select('id, name, standard, school').order('name'),
    ])
    setClasses(cls || [])
    setAllStudents(stu || [])
    const c = {}
    ;(enr || []).forEach((e) => { c[e.class_id] = (c[e.class_id] || 0) + 1 })
    setCounts(c)
  }

  useEffect(() => {
    if (!classId) { setRoster([]); return }
    loadRoster()
  }, [classId])

  async function loadRoster() {
    const { data } = await supabase
      .from('enrollments')
      .select('id, enrolled_at, student:students ( id, name, standard, school )')
      .eq('class_id', classId)
      .order('enrolled_at', { ascending: false })
    setRoster(data || [])
  }

  const selectedClass = classes.find((c) => c.id === classId)

  function openEnroll() {
    setPickStudentId('')
    setShowAll(!selectedClass?.level)
    setOpen(true)
  }

  // Candidates for enrollment: not already in this class, and — unless the
  // filter is switched off — matching the class's level (e.g. "Darjah 5",
  // "Tingkatan 3"), since that's the pool that actually belongs here.
  const candidates = useMemo(() => {
    const enrolledIds = new Set(roster.map((r) => r.student?.id))
    return allStudents.filter((s) => {
      if (enrolledIds.has(s.id)) return false
      if (showAll || !selectedClass?.level) return true
      return norm(s.standard) === norm(selectedClass.level)
    })
  }, [allStudents, roster, showAll, selectedClass])

  async function enroll(e) {
    e.preventDefault()
    if (!pickStudentId) return
    const { error } = await supabase.from('enrollments').insert({ student_id: pickStudentId, class_id: classId })
    if (error) return alert(error.code === '23505' ? 'That student is already in this class.' : error.message)
    setOpen(false)
    loadRoster()
    load()
  }

  async function unenroll(row) {
    if (!confirm(`Remove ${row.student?.name || 'this student'} from this class?`)) return
    await supabase.from('enrollments').delete().eq('id', row.id)
    loadRoster()
    load()
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Enrollments</h1><p>Pick a class to see and manage its students.</p></div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-body" style={{ padding: 18 }}>
          <div className="class-picker">
            {classes.length === 0 ? (
              <div className="empty" style={{ padding: '18px 0' }}>
                <strong>No classes yet</strong>Create a class on the Classes page first.
              </div>
            ) : (
              classes.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`class-chip${c.id === classId ? ' active' : ''}`}
                  onClick={() => setClassId(c.id)}
                >
                  <span className="name">{c.name}</span>
                  <span className="meta">
                    {c.level || 'No level set'} · {counts[c.id] || 0} student{counts[c.id] === 1 ? '' : 's'}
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
            <h3>{selectedClass.name} · {roster.length} student{roster.length === 1 ? '' : 's'}</h3>
            <button className="btn btn-primary btn-sm" onClick={openEnroll}>+ Enroll student</button>
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Student', render: (r) => r.student?.name || '—' },
              { key: 'standard', label: 'Standard', render: (r) => r.student?.standard || '—' },
              { key: 'school', label: 'School', render: (r) => r.student?.school || '—' },
              { key: 'enrolled_at', label: 'Enrolled', render: (r) => new Date(r.enrolled_at).toLocaleDateString() },
            ]}
            rows={roster}
            emptyTitle="No students enrolled"
            emptyHint="Enroll a student to get started."
            actions={(r) => <button className="btn btn-ghost btn-sm btn-danger" onClick={() => unenroll(r)}>Remove</button>}
          />
        </div>
      )}

      {open && selectedClass && (
        <Modal
          title={`Enroll student into ${selectedClass.name}`}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="enroll-form" disabled={!pickStudentId}>Enroll</button>
            </>
          }
        >
          <form id="enroll-form" onSubmit={enroll}>
            <div className="field">
              <label>Student</label>
              <select required value={pickStudentId} onChange={(e) => setPickStudentId(e.target.value)}>
                <option value="">Select a student…</option>
                {candidates.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.standard ? ` (${s.standard})` : ''}</option>
                ))}
              </select>
            </div>

            {candidates.length === 0 && (
              <p className="paste-note">
                {selectedClass.level
                  ? `No unenrolled students match "${selectedClass.level}".`
                  : 'No students available to enroll.'}
              </p>
            )}

            {selectedClass.level && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink-soft)' }}>
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
                Show all students (ignore "{selectedClass.level}" filter)
              </label>
            )}
          </form>
        </Modal>
      )}
    </>
  )
}
