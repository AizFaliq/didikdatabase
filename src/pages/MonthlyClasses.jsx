import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import StatCard from '../components/StatCard'

const thisMonth = () => new Date().toISOString().slice(0, 7) // 'YYYY-MM'

const MONTH_NAMES = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember']
// A few years back/forward is plenty for payroll lookups; regenerated each render off the current year.
const yearOptions = () => {
  const y = new Date().getFullYear()
  return [y - 2, y - 1, y, y + 1]
}

function monthRange(month) {
  const [y, m] = month.split('-').map(Number)
  const start = `${month}-01`
  const end = new Date(y, m, 0).toISOString().slice(0, 10) // last day of that month
  return { start, end }
}

function hoursBetween(start, end) {
  if (!start || !end) return null
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  return (eh * 60 + em - (sh * 60 + sm)) / 60
}

// Placeholder flat rate until real per-teacher/per-subject pay rates exist.
const RATE_PER_HOUR = 30

const fmtHours = (h) => (h == null ? '—' : (Math.round(h * 100) / 100).toString())
const fmtTime = (t) => (t ? t.slice(0, 5) : '—')
const fmtRM = (n) => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2 })

// Turns the flat classes + sessions-held data into teacher -> subject -> classes.
function buildGroups(classes, sessionCounts) {
  const byTeacher = new Map()
  classes.forEach((c) => {
    if (!c.teacher) return // classes with no teacher assigned don't belong to anyone's payment calc
    const tId = c.teacher.id
    if (!byTeacher.has(tId)) byTeacher.set(tId, { teacherId: tId, teacherName: c.teacher.name, subjects: new Map() })
    const entry = byTeacher.get(tId)
    const subjectKey = c.subject || 'Tiada subjek'
    if (!entry.subjects.has(subjectKey)) entry.subjects.set(subjectKey, [])
    const sessionCount = sessionCounts[c.id] || 0
    const perSessionHours = hoursBetween(c.start_time, c.end_time)
    entry.subjects.get(subjectKey).push({
      id: c.id,
      name: c.name,
      start_time: c.start_time,
      end_time: c.end_time,
      perSessionHours,
      sessionCount,
      totalHours: perSessionHours != null ? perSessionHours * sessionCount : null,
      payment: perSessionHours != null ? perSessionHours * sessionCount * RATE_PER_HOUR : null,
    })
  })

  return [...byTeacher.values()]
    .map((t) => {
      const subjects = [...t.subjects.entries()]
        .map(([subject, classesArr]) => ({
          subject,
          classes: classesArr,
          subjectHours: classesArr.reduce((sum, c) => sum + (c.totalHours || 0), 0),
          subjectSessions: classesArr.reduce((sum, c) => sum + c.sessionCount, 0),
          subjectPayment: classesArr.reduce((sum, c) => sum + (c.payment || 0), 0),
        }))
        .sort((a, b) => a.subject.localeCompare(b.subject))
      return {
        ...t,
        subjects,
        totalHours: subjects.reduce((sum, s) => sum + s.subjectHours, 0),
        totalSessions: subjects.reduce((sum, s) => sum + s.subjectSessions, 0),
        totalPayment: subjects.reduce((sum, s) => sum + s.subjectPayment, 0),
      }
    })
    .sort((a, b) => a.teacherName.localeCompare(b.teacherName))
}

export default function MonthlyClasses() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [month, setMonth] = useState(thisMonth())
  const [groups, setGroups] = useState([])
  const [selectedTeacherId, setSelectedTeacherId] = useState('') // admin drill-down; '' = overview table
  const [loading, setLoading] = useState(true)

  useEffect(() => { load() }, [month])

  async function load() {
    setLoading(true)
    const { start, end } = monthRange(month)

    // RLS scopes this automatically: a user (teacher login) only gets their
    // own class(es) back here; an admin gets every class.
    const { data: classes } = await supabase
      .from('classes')
      .select('id, name, subject, start_time, end_time, teacher:teachers ( id, name )')
      .order('name')

    const classIds = (classes || []).map((c) => c.id)
    const { data: sessions } = classIds.length
      ? await supabase
          .from('teacher_attendance')
          .select('class_id, session_date')
          .in('class_id', classIds)
          .gte('session_date', start)
          .lte('session_date', end)
      : { data: [] }

    const sessionCounts = {}
    ;(sessions || []).forEach((s) => { sessionCounts[s.class_id] = (sessionCounts[s.class_id] || 0) + 1 })

    setGroups(buildGroups(classes || [], sessionCounts))
    setSelectedTeacherId('')
    setLoading(false)
  }

  function renderDetail(group) {
    return (
      <>
        <div className="stat-grid" style={{ marginBottom: 18 }}>
          <StatCard label="Jumlah Sesi" value={group.totalSessions} sub="Sesi diajar bulan ini" />
          <StatCard label="Jumlah Jam" value={fmtHours(group.totalHours)} sub="Jam mengajar bulan ini" />
          <StatCard label="Anggaran Bayaran" value={fmtRM(group.totalPayment)} sub={`RM ${RATE_PER_HOUR}/jam (sementara)`} accent="paid" />
        </div>

        {group.subjects.map((s) => (
          <div className="card" key={s.subject} style={{ marginBottom: 18 }}>
            <div className="card-head">
              <h3>{s.subject}</h3>
              <span className="detail-value">{s.subjectSessions} sesi · {fmtHours(s.subjectHours)} jam · {fmtRM(s.subjectPayment)}</span>
            </div>
            <table>
              <thead>
                <tr><th>Kelas</th><th>Masa</th><th>Sesi</th><th>Jam/sesi</th><th>Jumlah jam</th><th style={{ textAlign: 'right' }}>Bayaran</th></tr>
              </thead>
              <tbody>
                {s.classes.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{fmtTime(c.start_time)}{c.end_time ? `–${fmtTime(c.end_time)}` : ''}</td>
                    <td>{c.sessionCount}</td>
                    <td>{fmtHours(c.perSessionHours)}</td>
                    <td>{fmtHours(c.totalHours)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtRM(c.payment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </>
    )
  }

  const soleGroup = !isAdmin ? groups[0] : null
  const selectedGroup = isAdmin ? groups.find((g) => g.teacherId === selectedTeacherId) : null

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Kelas Bulanan</h1>
          <p>Sesi dan jam mengajar setiap bulan, untuk kiraan bayaran.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select
            value={Number(month.split('-')[1])}
            onChange={(e) => setMonth(`${month.split('-')[0]}-${String(e.target.value).padStart(2, '0')}`)}
            className="input-standalone"
          >
            {MONTH_NAMES.map((name, idx) => <option key={name} value={idx + 1}>{name}</option>)}
          </select>
          <select
            value={month.split('-')[0]}
            onChange={(e) => setMonth(`${e.target.value}-${month.split('-')[1]}`)}
            className="input-standalone"
          >
            {yearOptions().map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="empty"><strong>Memuatkan…</strong></div>
      ) : isAdmin ? (
        selectedGroup ? (
          <>
            <button className="btn btn-sm" style={{ marginBottom: 18 }} onClick={() => setSelectedTeacherId('')}>← Semua guru</button>
            <h2 style={{ marginBottom: 14 }}>{selectedGroup.teacherName}</h2>
            {renderDetail(selectedGroup)}
          </>
        ) : groups.length === 0 ? (
          <div className="empty"><strong>Tiada kelas ditugaskan</strong>Tiada guru dengan kelas bulan ini.</div>
        ) : (
          <div className="card">
            <table>
              <thead>
                <tr><th>Guru</th><th>Subjek</th><th>Sesi</th><th>Jam</th><th>Anggaran Bayaran</th><th style={{ textAlign: 'right' }}>Tindakan</th></tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.teacherId}>
                    <td>{g.teacherName}</td>
                    <td>{g.subjects.map((s) => s.subject).join(', ')}</td>
                    <td>{g.totalSessions}</td>
                    <td>{fmtHours(g.totalHours)}</td>
                    <td>{fmtRM(g.totalPayment)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setSelectedTeacherId(g.teacherId)}>View details</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : soleGroup ? (
        renderDetail(soleGroup)
      ) : (
        <div className="empty"><strong>Tiada kelas ditugaskan</strong>Anda tiada kelas ditugaskan buat masa ini.</div>
      )}
    </>
  )
}
