// Pure pay-attribution logic for Kelas Bulanan — kept separate from
// MonthlyClasses.jsx (which pulls in React/Supabase) so it can be
// unit-tested without a browser or a live database.

export function hoursBetween(start, end) {
  if (!start || !end) return null
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  return (eh * 60 + em - (sh * 60 + sm)) / 60
}

// Turns classes + individual sessions (each possibly covered by a
// replacement) + material-expenses into teacher -> subject -> classes.
// A session's hours/pay follow whoever actually taught it: the class's
// normal teacher, or the recorded replacement if that session was covered.
// `ratesByTeacher` is { [teacherId]: { [subject]: ratePerHour } } — the
// hourly rate privately agreed between the centre and that teacher for that
// subject. A teacher+subject combo with no entry there has no agreed rate
// yet: it's flagged (rateMissing) and pays RM0 rather than guessing a
// number, since real rates vary per teacher and per subject.
export function buildGroups(classes, sessions, expensesByClass, ratesByTeacher = {}) {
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
          const rate = ratesByTeacher[t.teacherId]?.[subject]
          const rateMissing = rate == null
          const classesArr = [...classesMap.values()].map((c) => {
            const totalHours = c.perSessionHours != null ? c.perSessionHours * c.sessionCount : null
            const payment = totalHours != null && !rateMissing ? totalHours * rate : 0
            return { ...c, totalHours, payment, grandTotal: payment + c.expenseTotal }
          })
          return {
            subject,
            ratePerHour: rateMissing ? null : rate,
            rateMissing,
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
        hasMissingRates: subjects.some((s) => s.rateMissing),
        totalHours: subjects.reduce((sum, s) => sum + s.subjectHours, 0),
        totalSessions: subjects.reduce((sum, s) => sum + s.subjectSessions, 0),
        totalPayment,
        totalExpenses,
        grandTotal: totalPayment + totalExpenses,
      }
    })
    .sort((a, b) => a.teacherName.localeCompare(b.teacherName))
}
