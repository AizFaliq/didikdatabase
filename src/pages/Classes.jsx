import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const BLANK = { name: '', subject: '', level: '', class_type: 'group', day_of_week: 'Monday', start_time: '', end_time: '', teacher_id: '' }

export default function Classes() {
  const [rows, setRows] = useState([])
  const [teachers, setTeachers] = useState([])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState(null)
  const [roster, setRoster] = useState(null) // { class, students[] } for the "view students" modal
  const [typeFilter, setTypeFilter] = useState('all') // 'all' | 'group' | 'personal'

  useEffect(() => { load() }, [])

  async function load() {
    // Pull classes with their assigned teacher's name in one query (FK join).
    const { data: cls } = await supabase
      .from('classes')
      .select('*, teacher:teachers ( id, name )')
      .order('created_at', { ascending: false })
    setRows(cls || [])

    const { data: tch } = await supabase.from('teachers').select('id, name').order('name')
    setTeachers(tch || [])
  }

  function openCreate() { setForm(BLANK); setEditingId(null); setOpen(true) }
  function openEdit(c) {
    setForm({
      name: c.name ?? '', subject: c.subject ?? '', level: c.level ?? '',
      class_type: c.class_type ?? 'group',
      day_of_week: c.day_of_week ?? 'Monday',
      start_time: c.start_time ?? '', end_time: c.end_time ?? '',
      teacher_id: c.teacher_id ?? '',
    })
    setEditingId(c.id)
    setOpen(true)
  }

  async function save(e) {
    e.preventDefault()
    const payload = { ...form, teacher_id: form.teacher_id || null }
    const { error } = editingId
      ? await supabase.from('classes').update(payload).eq('id', editingId)
      : await supabase.from('classes').insert(payload)
    if (error) return alert(error.message)
    setOpen(false)
    load()
  }

  async function remove(c) {
    if (!confirm(`Delete class "${c.name}"?`)) return
    await supabase.from('classes').delete().eq('id', c.id)
    load()
  }

  // "View students" — read the roster through the enrollments join table.
  async function viewStudents(c) {
    const { data } = await supabase
      .from('enrollments')
      .select('student:students ( id, name, school )')
      .eq('class_id', c.id)
    setRoster({ class: c, students: (data || []).map((e) => e.student).filter(Boolean) })
  }

  // Unenroll every student from one class — e.g. a class carries over into
  // the new year but its roster needs to start empty again.
  async function resetClassEnrollments(c) {
    const { count } = await supabase
      .from('enrollments')
      .select('*', { count: 'exact', head: true })
      .eq('class_id', c.id)
    if (!count) return alert(`"${c.name}" has no students enrolled.`)
    if (!confirm(`Remove all ${count} student${count === 1 ? '' : 's'} from "${c.name}"? This cannot be undone.`)) return
    const { error } = await supabase.from('enrollments').delete().eq('class_id', c.id)
    if (error) return alert(error.message)
    if (roster?.class.id === c.id) setRoster({ class: c, students: [] })
    alert(`Removed all students from "${c.name}".`)
  }

  // Yearly reset — unenroll every student from every class in one go.
  // Classes and student records themselves are untouched, only rosters.
  async function resetAllEnrollments() {
    const { count } = await supabase.from('enrollments').select('*', { count: 'exact', head: true })
    if (!count) return alert('No enrollments to reset.')
    if (!confirm(
      `Yearly reset: remove ALL ${count} student enrollment${count === 1 ? '' : 's'} across every class?\n\n` +
      `Classes and students are kept — only rosters are cleared. This cannot be undone.`
    )) return
    const { error } = await supabase.from('enrollments').delete().not('id', 'is', null)
    if (error) return alert(error.message)
    setRoster(null)
    alert('All class rosters have been reset.')
  }

  const filteredRows = typeFilter === 'all' ? rows : rows.filter((r) => (r.class_type || 'group') === typeFilter)

  const columns = [
    { key: 'name', label: 'Class' },
    {
      key: 'class_type', label: 'Type',
      render: (r) => (
        <span className={`type-tag ${r.class_type === 'personal' ? 'personal' : 'group'}`}>
          {r.class_type === 'personal' ? 'Personal' : 'Group'}
        </span>
      ),
    },
    { key: 'subject', label: 'Subject' },
    { key: 'level', label: 'Level' },
    { key: 'schedule', label: 'Schedule', render: (r) => `${r.day_of_week || '—'} ${r.start_time?.slice(0,5) || ''}${r.end_time ? '–' + r.end_time.slice(0,5) : ''}` },
    { key: 'teacher', label: 'Teacher', render: (r) => r.teacher?.name || '—' },
  ]

  return (
    <>
      <div className="page-head">
        <div><h1>Classes</h1><p>{filteredRows.length} class{filteredRows.length === 1 ? '' : 'es'} scheduled.</p></div>
        <div className="row-actions">
          <button className="btn btn-danger" onClick={resetAllEnrollments} title="Unenroll every student from every class">
            Yearly reset
          </button>
          <button className="btn btn-primary" onClick={openCreate}>+ Create class</button>
        </div>
      </div>

      <div className="seg">
        <button className={typeFilter === 'all' ? 'on' : ''} onClick={() => setTypeFilter('all')}>All</button>
        <button className={typeFilter === 'group' ? 'on' : ''} onClick={() => setTypeFilter('group')}>Group</button>
        <button className={typeFilter === 'personal' ? 'on' : ''} onClick={() => setTypeFilter('personal')}>Personal</button>
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          rows={filteredRows}
          emptyTitle="No classes yet"
          emptyHint="Create a class and assign a teacher."
          actions={(r) => (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => viewStudents(r)}>Students</button>
              <button className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}>Edit</button>
              <button className="btn btn-ghost btn-sm btn-danger" onClick={() => resetClassEnrollments(r)} title="Remove all students from this class">Reset</button>
              <button className="btn btn-ghost btn-sm btn-danger" onClick={() => remove(r)}>Delete</button>
            </>
          )}
        />
      </div>

      {/* Create / edit class */}
      {open && (
        <Modal
          title={editingId ? 'Edit class' : 'Create class'}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="class-form">{editingId ? 'Save changes' : 'Create class'}</button>
            </>
          }
        >
          <form id="class-form" onSubmit={save}>
            <div className="field">
              <label>Class name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Form 4 Add Maths" />
            </div>
            <div className="field">
              <label>Class type</label>
              <div className="seg">
                <button type="button" className={form.class_type === 'group' ? 'on' : ''} onClick={() => setForm({ ...form, class_type: 'group' })}>Group</button>
                <button type="button" className={form.class_type === 'personal' ? 'on' : ''} onClick={() => setForm({ ...form, class_type: 'personal' })}>Personal</button>
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Subject</label>
                <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              </div>
              <div className="field">
                <label>Level</label>
                <input value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder="Form 4" />
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Day</label>
                <select value={form.day_of_week} onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}>
                  {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Teacher</label>
                <select value={form.teacher_id} onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}>
                  <option value="">Unassigned</option>
                  {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>
            <div className="field-row">
              <div className="field">
                <label>Start time</label>
                <input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
              </div>
              <div className="field">
                <label>End time</label>
                <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* View students in class */}
      {roster && (
        <Modal title={`Students in ${roster.class.name}`} onClose={() => setRoster(null)}
          footer={
            <>
              <button className="btn btn-danger" onClick={() => resetClassEnrollments(roster.class)} disabled={!roster.students.length}>
                Remove all students
              </button>
              <button className="btn" onClick={() => setRoster(null)}>Close</button>
            </>
          }>
          <DataTable
            columns={[{ key: 'name', label: 'Name' }, { key: 'school', label: 'School' }]}
            rows={roster.students}
            emptyTitle="No students enrolled"
            emptyHint="Enroll students from the Enrollments page."
          />
        </Modal>
      )}
    </>
  )
}
