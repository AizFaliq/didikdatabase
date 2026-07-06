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
    if (error) return alert(error.code === '23505' ? 'Pelajar itu sudah berada dalam kelas ini.' : error.message)
    setOpen(false)
    loadRoster()
    load()
  }

  async function unenroll(row) {
    if (!confirm(`Alih keluar ${row.student?.name || 'pelajar ini'} dari kelas ini?`)) return
    await supabase.from('enrollments').delete().eq('id', row.id)
    loadRoster()
    load()
  }

  return (
    <>
      <div className="page-head">
        <div><h1>Pendaftaran</h1><p>Pilih satu kelas untuk melihat dan mengurus pelajarnya.</p></div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-body" style={{ padding: 18 }}>
          <div className="class-picker">
            {classes.length === 0 ? (
              <div className="empty" style={{ padding: '18px 0' }}>
                <strong>Tiada kelas lagi</strong>Cipta satu kelas di halaman Kelas dahulu.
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
                    {c.level || 'Tiada tahap ditetapkan'} · {counts[c.id] || 0} pelajar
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
            <h3>{selectedClass.name} · {roster.length} pelajar</h3>
            <button className="btn btn-primary btn-sm" onClick={openEnroll}>+ Enroll student</button>
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Pelajar', render: (r) => r.student?.name || '—' },
              { key: 'standard', label: 'Darjah/Tingkatan', render: (r) => r.student?.standard || '—' },
              { key: 'school', label: 'Sekolah', render: (r) => r.student?.school || '—' },
              { key: 'enrolled_at', label: 'Tarikh Daftar', render: (r) => new Date(r.enrolled_at).toLocaleDateString() },
            ]}
            rows={roster}
            emptyTitle="Tiada pelajar berdaftar"
            emptyHint="Daftarkan seorang pelajar untuk bermula."
            actions={(r) => <button className="btn btn-ghost btn-sm btn-danger" onClick={() => unenroll(r)}>Remove</button>}
          />
        </div>
      )}

      {open && selectedClass && (
        <Modal
          title={`Daftarkan pelajar ke ${selectedClass.name}`}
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
              <label>Pelajar</label>
              <select required value={pickStudentId} onChange={(e) => setPickStudentId(e.target.value)}>
                <option value="">Pilih seorang pelajar…</option>
                {candidates.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.standard ? ` (${s.standard})` : ''}</option>
                ))}
              </select>
            </div>

            {candidates.length === 0 && (
              <p className="paste-note">
                {selectedClass.level
                  ? `Tiada pelajar belum berdaftar yang sepadan dengan "${selectedClass.level}".`
                  : 'Tiada pelajar tersedia untuk didaftarkan.'}
              </p>
            )}

            {selectedClass.level && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink-soft)' }}>
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
                Tunjukkan semua pelajar (abaikan tapisan "{selectedClass.level}")
              </label>
            )}
          </form>
        </Modal>
      )}
    </>
  )
}
