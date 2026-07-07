import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import StatCard from '../components/StatCard'
import Modal from '../components/Modal'
// jsPDF + autoTable add ~400KB — loaded on demand (see buildSummaryPdf)
// instead of on every visit to this page, most of which never touch it.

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
const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

// Fetches the sidebar logo and returns it as a small data URL jsPDF can
// embed. logo.png is 806×707px (~220KB) but only ever shown at 16×16mm in
// the slip — embedding it at full resolution was what made early test PDFs
// balloon to ~1.7MB. Downscaling to 128px first keeps each slip lean.
// The slip still renders fine without it if this fails (offline, 404, etc).
async function loadLogoDataUrl() {
  try {
    const res = await fetch('/logo.png')
    if (!res.ok) return null
    const blob = await res.blob()
    const bitmap = await createImageBitmap(blob)
    const size = 128
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const scale = Math.min(size / bitmap.width, size / bitmap.height)
    const w = bitmap.width * scale
    const h = bitmap.height * scale
    canvas.getContext('2d').drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

const BRAND_COLOR = [46, 74, 139] // matches --primary in index.css

// Builds a one-page claim-slip PDF for one teacher's month — meant to be
// sent to admin as the formal request for that month's payment.
async function buildSummaryPdf(group, month) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])

  const [y, m] = month.split('-').map(Number)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginX = 14
  const usableWidth = pageWidth - marginX * 2

  // Thin letterhead accent bar across the top of the page.
  doc.setFillColor(...BRAND_COLOR)
  doc.rect(0, 0, pageWidth, 3, 'F')

  let cursorY = 18
  const logo = await loadLogoDataUrl()
  if (logo) doc.addImage(logo, 'PNG', marginX, cursorY - 7, 16, 16)

  const textX = logo ? marginX + 20 : marginX
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...BRAND_COLOR)
  doc.text('Centre', textX, cursorY)
  doc.setFontSize(10.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(110)
  doc.text('Slip Tuntutan Bayaran Guru', textX, cursorY + 6)
  doc.setTextColor(0)

  // Info box: guru / bulan / tarikh dijana, laid out as three even columns.
  const boxY = cursorY + 14
  const boxHeight = 20
  doc.setFillColor(245, 247, 251)
  doc.roundedRect(marginX, boxY, usableWidth, boxHeight, 3, 3, 'F')

  const generatedOn = new Date().toLocaleDateString('ms', { day: 'numeric', month: 'long', year: 'numeric' })
  const colWidth = usableWidth / 3
  ;[
    ['GURU', group.teacherName],
    ['BULAN', `${MONTH_NAMES[m - 1]} ${y}`],
    ['TARIKH DIJANA', generatedOn],
  ].forEach(([label, value], i) => {
    const colX = marginX + i * colWidth + 6
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(140)
    doc.text(label, colX, boxY + 7)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    doc.setTextColor(25)
    doc.text(value, colX, boxY + 15)
  })
  doc.setTextColor(0)

  const rows = []
  group.subjects.forEach((s) => {
    s.classes.forEach((c) => {
      rows.push([
        c.name + (c.isCover ? ' (Gantian)' : ''),
        s.subject,
        c.start_time && c.end_time ? `${fmtTime(c.start_time)}–${fmtTime(c.end_time)}` : '—',
        String(c.sessionCount),
        fmtHours(c.totalHours),
        fmtRM(c.payment),
        c.expenseTotal > 0 ? fmtRM(c.expenseTotal) : '—',
        fmtRM(c.grandTotal),
      ])
    })
  })

  autoTable(doc, {
    startY: boxY + boxHeight + 10,
    head: [['Kelas', 'Subjek', 'Masa', 'Sesi', 'Jam', 'Bayaran', 'Bahan', 'Jumlah']],
    body: rows,
    theme: 'striped',
    headStyles: { fillColor: BRAND_COLOR, textColor: 255, fontSize: 9, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 248, 251] },
    styles: { fontSize: 8.5, cellPadding: 3, textColor: 40, lineColor: [230, 232, 238], lineWidth: 0.2 },
    columnStyles: {
      3: { halign: 'center' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: marginX, right: marginX },
  })

  // Totals: a bordered breakdown box, then a solid highlighted bar for the
  // grand total — reads as "the number that matters" instead of one more line.
  const boxWidth = 90
  const totalsX = pageWidth - marginX - boxWidth
  const rowHeight = 7
  let rowY = doc.lastAutoTable.finalY + 10

  doc.setDrawColor(225, 227, 233)
  doc.setLineWidth(0.3)
  doc.roundedRect(totalsX, rowY, boxWidth, rowHeight * 4 + 4, 2, 2, 'S')

  let lineY = rowY + 6
  ;[
    ['Jumlah Sesi', String(group.totalSessions)],
    ['Jumlah Jam', fmtHours(group.totalHours)],
    ['Bayaran Mengajar', fmtRM(group.totalPayment)],
    ['Perbelanjaan Bahan', fmtRM(group.totalExpenses)],
  ].forEach(([label, value]) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(90)
    doc.text(label, totalsX + 6, lineY)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(20)
    doc.text(value, totalsX + boxWidth - 6, lineY, { align: 'right' })
    lineY += rowHeight
  })

  const totalBarY = rowY + rowHeight * 4 + 4 + 3
  const totalBarHeight = 13
  doc.setFillColor(...BRAND_COLOR)
  doc.roundedRect(totalsX, totalBarY, boxWidth, totalBarHeight, 2, 2, 'F')
  doc.setTextColor(255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text('JUMLAH KESELURUHAN', totalsX + 6, totalBarY + 8.5)
  doc.setFontSize(12)
  doc.text(fmtRM(group.grandTotal), totalsX + boxWidth - 6, totalBarY + 8.5, { align: 'right' })
  doc.setTextColor(0)
  doc.setFont('helvetica', 'normal')

  doc.setFontSize(8)
  doc.setTextColor(160)
  doc.text('Slip ini dijana secara automatik melalui sistem Centre.', pageWidth / 2, pageHeight - 10, { align: 'center' })
  doc.setTextColor(0)

  return doc
}

// Turns classes + individual sessions (each possibly covered by a
// replacement) + material-expenses into teacher -> subject -> classes.
// A session's hours/pay follow whoever actually taught it: the class's
// normal teacher, or the recorded replacement if that session was covered.
function buildGroups(classes, sessions, expensesByClass) {
  const classesById = new Map(classes.map((c) => [c.id, c]))
  const byTeacher = new Map()

  function classRow(teacherId, teacherName, c, isCover) {
    if (!byTeacher.has(teacherId)) byTeacher.set(teacherId, { teacherId, teacherName, subjects: new Map() })
    const entry = byTeacher.get(teacherId)
    const subjectKey = c.subject || 'Tiada subjek'
    if (!entry.subjects.has(subjectKey)) entry.subjects.set(subjectKey, new Map())
    const classesMap = entry.subjects.get(subjectKey)
    if (!classesMap.has(c.id)) {
      // Materials stay attributed to the class's normal teacher only — a
      // one-off substitute isn't who bought/logged the class's supplies.
      const expenses = isCover ? [] : (expensesByClass[c.id] || [])
      classesMap.set(c.id, {
        id: c.id,
        name: c.name,
        start_time: c.start_time,
        end_time: c.end_time,
        isCover,
        perSessionHours: hoursBetween(c.start_time, c.end_time),
        sessionCount: 0,
        expenses,
        expenseTotal: expenses.reduce((sum, e) => sum + Number(e.amount), 0),
      })
    }
    return classesMap.get(c.id)
  }

  // Seed every class under its normal teacher even with 0 sessions this
  // month, so a quiet class is still visible and its materials still logged.
  classes.forEach((c) => { if (c.teacher) classRow(c.teacher.id, c.teacher.name, c, false) })

  // Each held session is credited to whoever actually taught it. A session
  // covered by someone outside the system (replacement_note, no real teacher
  // record — typically paid in cash on the spot) is intentionally left
  // uncredited: it shouldn't inflate the absent teacher's pay just because
  // nobody in the system covered it, and it has no teacher record to credit instead.
  sessions.forEach((s) => {
    const c = classesById.get(s.class_id)
    if (!c) return
    if (s.status === 'absent' && !s.replacement) return // uncovered or covered externally — nothing to attribute
    const covering = s.status === 'absent' ? s.replacement : null
    const teacherId = covering ? covering.id : c.teacher?.id
    const teacherName = covering ? covering.name : c.teacher?.name
    if (!teacherId) return // no assigned teacher — nothing to attribute
    classRow(teacherId, teacherName, c, !!covering).sessionCount++
  })

  return [...byTeacher.values()]
    .map((t) => {
      const subjects = [...t.subjects.entries()]
        .map(([subject, classesMap]) => {
          const classesArr = [...classesMap.values()].map((c) => {
            const totalHours = c.perSessionHours != null ? c.perSessionHours * c.sessionCount : null
            const payment = totalHours != null ? totalHours * RATE_PER_HOUR : null
            return { ...c, totalHours, payment, grandTotal: (payment || 0) + c.expenseTotal }
          })
          return {
            subject,
            classes: classesArr,
            subjectHours: classesArr.reduce((sum, c) => sum + (c.totalHours || 0), 0),
            subjectSessions: classesArr.reduce((sum, c) => sum + c.sessionCount, 0),
            subjectPayment: classesArr.reduce((sum, c) => sum + (c.payment || 0), 0),
            subjectExpenses: classesArr.reduce((sum, c) => sum + c.expenseTotal, 0),
          }
        })
        .sort((a, b) => a.subject.localeCompare(b.subject))
      const totalPayment = subjects.reduce((sum, s) => sum + s.subjectPayment, 0)
      const totalExpenses = subjects.reduce((sum, s) => sum + s.subjectExpenses, 0)
      return {
        ...t,
        subjects,
        totalHours: subjects.reduce((sum, s) => sum + s.subjectHours, 0),
        totalSessions: subjects.reduce((sum, s) => sum + s.subjectSessions, 0),
        totalPayment,
        totalExpenses,
        grandTotal: totalPayment + totalExpenses,
      }
    })
    .sort((a, b) => a.teacherName.localeCompare(b.teacherName))
}

export default function MonthlyClasses() {
  const { profile, user } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [month, setMonth] = useState(thisMonth())
  const [groups, setGroups] = useState([])
  const [selectedTeacherId, setSelectedTeacherId] = useState('') // admin drill-down; '' = overview table
  const [loading, setLoading] = useState(true)
  const [expenseClassId, setExpenseClassId] = useState(null) // set while the materials modal is open
  const [expenseForm, setExpenseForm] = useState({ amount: '', description: '' })
  const [savingExpense, setSavingExpense] = useState(false)
  const [slip, setSlip] = useState(null) // { url, blob, fileName } for the generated PDF, while the preview modal is open
  const [generatingSlip, setGeneratingSlip] = useState(false)

  // Blob URLs aren't garbage-collected on their own — release the last one
  // if the page unmounts (e.g. nav away) while the preview is still open.
  useEffect(() => () => { if (slip?.url) URL.revokeObjectURL(slip.url) }, [slip])

  // Changing the month invalidates an admin's drill-down (that teacher may
  // have nothing this month); adding/deleting an expense reloads without
  // touching it, so the modal and drill-down both stay put.
  useEffect(() => { setSelectedTeacherId(''); load() }, [month])

  async function load() {
    setLoading(true)
    const { start, end } = monthRange(month)

    // Every teacher can read every class now (a substitute needs to find and
    // cover a class that isn't their own) — Kelas Bulanan itself still shows
    // a non-admin only their own summary, via profile.teacher_id below.
    const { data: classes } = await supabase
      .from('classes')
      .select('id, name, subject, start_time, end_time, teacher:teachers ( id, name )')
      .order('name')

    const classIds = (classes || []).map((c) => c.id)
    const [{ data: sessions }, { data: expenses }] = classIds.length
      ? await Promise.all([
          supabase
            .from('teacher_attendance')
            .select('class_id, session_date, status, replacement_note, replacement:teachers!replacement_teacher_id ( id, name )')
            .in('class_id', classIds)
            .gte('session_date', start)
            .lte('session_date', end),
          supabase
            .from('class_expenses')
            .select('id, class_id, amount, description, created_at')
            .in('class_id', classIds)
            .eq('month', start)
            .order('created_at'),
        ])
      : [{ data: [] }, { data: [] }]

    const expensesByClass = {}
    ;(expenses || []).forEach((e) => {
      (expensesByClass[e.class_id] ||= []).push(e)
    })

    setGroups(buildGroups(classes || [], sessions || [], expensesByClass))
    setLoading(false)
  }

  function openExpenseModal(classId) {
    setExpenseForm({ amount: '', description: '' })
    setExpenseClassId(classId)
  }

  // Classes are unique across teachers, so a flat search across every group is fine.
  function findClass(classId) {
    for (const g of groups) {
      for (const s of g.subjects) {
        const found = s.classes.find((c) => c.id === classId)
        if (found) return found
      }
    }
    return null
  }

  async function addExpense(e) {
    e.preventDefault()
    const amount = Number(expenseForm.amount)
    if (!amount || amount <= 0) return alert('Masukkan jumlah yang sah.')
    setSavingExpense(true)
    const { error } = await supabase.from('class_expenses').insert({
      class_id: expenseClassId,
      month: `${month}-01`,
      amount,
      description: expenseForm.description.trim() || null,
      created_by: user?.id ?? null,
    })
    setSavingExpense(false)
    if (error) return alert(error.message)
    setExpenseForm({ amount: '', description: '' })
    await load() // expenseClassId stays set, so the modal re-renders with the fresh list
  }

  async function deleteExpense(id) {
    if (!confirm('Padam perbelanjaan ini?')) return
    const { error } = await supabase.from('class_expenses').delete().eq('id', id)
    if (error) return alert(error.message)
    await load()
  }

  async function generateSlip(group) {
    setGeneratingSlip(true)
    try {
      const doc = await buildSummaryPdf(group, month)
      const blob = doc.output('blob')
      const url = URL.createObjectURL(blob)
      const [y, m] = month.split('-')
      const fileName = `${slugify(group.teacherName)}-${m}-${y}.pdf`
      // The cleanup effect above revokes whichever URL was previously in
      // `slip` (if any) the moment this replaces it — no need to do it here too.
      setSlip({ url, blob, fileName })
      // Browsers reliably render a PDF when navigated to directly, but not
      // when the same blob URL is embedded in a nested <iframe> — that
      // renders blank. Opening a real tab is the part that actually works.
      // This still runs inside the click handler (via the chain of awaits
      // above), so it isn't blocked as an unsolicited popup.
      window.open(url, '_blank')

      // Persist to Storage so admin/teacher can find this slip again later
      // without regenerating it. Deterministic path (same teacher + same
      // month = same file) means regenerating just overwrites the old copy.
      const path = `${group.teacherId}/${fileName}`
      const { error: uploadError } = await supabase.storage
        .from('slips')
        .upload(path, blob, { contentType: 'application/pdf', upsert: true })
      if (uploadError) console.error('Gagal menyimpan slip ke storan:', uploadError.message)
    } catch (err) {
      alert('Gagal menjana PDF: ' + err.message)
    } finally {
      setGeneratingSlip(false)
    }
  }

  function previewSlip() {
    window.open(slip.url, '_blank')
  }

  // Web Share API is the only way a browser can hand a generated file
  // straight to WhatsApp's own share sheet; where it's unsupported (mostly
  // desktop), fall back to asking the user to download and attach manually.
  async function shareSlip() {
    const file = new File([slip.blob], slip.fileName, { type: 'application/pdf' })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: slip.fileName, text: 'Slip tuntutan bayaran' })
      } catch (err) {
        if (err.name !== 'AbortError') alert('Gagal berkongsi: ' + err.message)
      }
    } else {
      alert('Peranti/pelayar ini tidak menyokong perkongsian fail terus. Sila muat turun PDF dan lampirkan secara manual di WhatsApp.')
    }
  }

  function renderDetail(group) {
    return (
      <>
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginBottom: 14 }}>
          <button className="btn btn-sm" onClick={() => generateSlip(group)} disabled={generatingSlip}>
            {generatingSlip ? 'Menjana…' : 'Generate Slip (PDF)'}
          </button>
        </div>

        <div className="stat-grid" style={{ marginBottom: 18 }}>
          <StatCard label="Jumlah Sesi" value={group.totalSessions} sub="Sesi diajar bulan ini" />
          <StatCard label="Jumlah Jam" value={fmtHours(group.totalHours)} sub="Jam mengajar bulan ini" />
          <StatCard label="Bayaran Mengajar" value={fmtRM(group.totalPayment)} sub={`RM ${RATE_PER_HOUR}/jam (sementara)`} />
          <StatCard label="Perbelanjaan Bahan" value={fmtRM(group.totalExpenses)} sub="Kertas, marker, dll." />
          <StatCard label="Jumlah Keseluruhan" value={fmtRM(group.grandTotal)} sub="Bayaran + perbelanjaan" accent="paid" />
        </div>

        {group.subjects.map((s) => (
          <div className="card" key={s.subject} style={{ marginBottom: 18 }}>
            <div className="card-head">
              <h3>{s.subject}</h3>
            </div>
            <table>
              <thead>
                <tr><th>Kelas</th><th>Masa</th><th>Sesi</th><th>Jam/sesi</th><th>Jumlah jam</th><th>Bayaran</th><th>Bahan</th><th style={{ textAlign: 'right' }}>Jumlah</th></tr>
              </thead>
              <tbody>
                {s.classes.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}{c.isCover && <span className="cancel-tag" style={{ marginLeft: 6 }}>Gantian</span>}</td>
                    <td>{fmtTime(c.start_time)}{c.end_time ? `–${fmtTime(c.end_time)}` : ''}</td>
                    <td>{c.sessionCount}</td>
                    <td>{fmtHours(c.perSessionHours)}</td>
                    <td>{fmtHours(c.totalHours)}</td>
                    <td>{fmtRM(c.payment)}</td>
                    <td>
                      {c.isCover ? '—' : (
                        <button className="btn btn-ghost btn-sm" onClick={() => openExpenseModal(c.id)}>
                          {c.expenseTotal > 0 ? fmtRM(c.expenseTotal) : '+ Add'}
                        </button>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>{fmtRM(c.grandTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </>
    )
  }

  // groups now contains every teacher (RLS opened up class visibility for
  // the substitute-teacher flow), so a non-admin's own data has to be
  // picked out explicitly rather than assumed to be the only entry.
  const soleGroup = !isAdmin ? groups.find((g) => g.teacherId === profile?.teacher_id) : null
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
                <tr><th>Guru</th><th>Subjek</th><th>Sesi</th><th>Jam</th><th>Bayaran</th><th>Bahan</th><th>Jumlah</th><th style={{ textAlign: 'right' }}>Tindakan</th></tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.teacherId}>
                    <td>{g.teacherName}</td>
                    <td>{g.subjects.map((s) => s.subject).join(', ')}</td>
                    <td>{g.totalSessions}</td>
                    <td>{fmtHours(g.totalHours)}</td>
                    <td>{fmtRM(g.totalPayment)}</td>
                    <td>{fmtRM(g.totalExpenses)}</td>
                    <td>{fmtRM(g.grandTotal)}</td>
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

      {expenseClassId && (() => {
        const c = findClass(expenseClassId)
        return (
          <Modal title={`Bahan — ${c?.name || ''}`} onClose={() => setExpenseClassId(null)}>
            {c?.expenses.length > 0 && (
              <table style={{ marginBottom: 16 }}>
                <thead><tr><th>Catatan</th><th>Jumlah</th><th style={{ textAlign: 'right' }}>Padam</th></tr></thead>
                <tbody>
                  {c.expenses.map((e) => (
                    <tr key={e.id}>
                      <td>{e.description || '—'}</td>
                      <td>{fmtRM(e.amount)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn btn-ghost btn-sm btn-danger" onClick={() => deleteExpense(e.id)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <form onSubmit={addExpense}>
              <div className="field-row">
                <div className="field">
                  <label>Jumlah (RM)</label>
                  <input
                    type="number" step="0.01" min="0" required
                    value={expenseForm.amount}
                    onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Catatan</label>
                  <input
                    placeholder="cth. Kertas fotostat"
                    value={expenseForm.description}
                    onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  />
                </div>
              </div>
              <button className="btn btn-primary btn-sm" disabled={savingExpense}>
                {savingExpense ? 'Menyimpan…' : '+ Add expense'}
              </button>
            </form>
          </Modal>
        )
      })()}

      {slip && (
        <Modal title={slip.fileName} onClose={() => setSlip(null)}>
          <p style={{ margin: '0 0 4px', color: 'var(--ink-soft)' }}>
            Slip telah dijana dan disimpan. Ia sepatutnya terbuka dalam tab baharu — jika tidak, klik
            "Preview" di bawah (pelayar mungkin menyekat tab yang terbuka secara automatik).
          </p>
          <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button className="btn btn-sm" onClick={previewSlip}>Preview</button>
            <a className="btn btn-sm" href={slip.url} download={slip.fileName}>Download</a>
            <button className="btn btn-primary btn-sm" onClick={shareSlip}>Share to WhatsApp</button>
          </div>
        </Modal>
      )}
    </>
  )
}
