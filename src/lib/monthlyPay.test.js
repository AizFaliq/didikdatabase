import { describe, it, expect } from 'vitest'
import { buildGroups, hoursBetween } from './monthlyPay'

const teacherA = { id: 'A', name: 'Aisha' }
const teacherB = { id: 'B', name: 'Bala' }
const RATE = 25 // arbitrary agreed rate used across these tests

function makeClass(overrides = {}) {
  return {
    id: 'c1',
    name: 'Maths P5',
    subject: 'Maths',
    start_time: '14:00',
    end_time: '15:30', // 1.5 hours
    teacher: teacherA,
    ...overrides,
  }
}

function groupFor(groups, teacherId) {
  return groups.find((g) => g.teacherId === teacherId)
}

function classIn(group, classId) {
  return group.subjects.flatMap((s) => s.classes).find((c) => c.id === classId)
}

describe('hoursBetween', () => {
  it('computes fractional hours between two times', () => {
    expect(hoursBetween('14:00', '15:30')).toBe(1.5)
  })

  it('returns null when either time is missing', () => {
    expect(hoursBetween(null, '15:30')).toBeNull()
    expect(hoursBetween('14:00', null)).toBeNull()
  })
})

describe('buildGroups', () => {
  it('credits a normal (present) session to the class\'s own teacher, at their agreed rate', () => {
    const classes = [makeClass()]
    const sessions = [{ class_id: 'c1', status: 'present', replacement: null }]
    const rates = { A: { Maths: RATE } }
    const groups = buildGroups(classes, sessions, {}, rates)

    const a = groupFor(groups, 'A')
    expect(a).toBeTruthy()
    const c = classIn(a, 'c1')
    expect(c.sessionCount).toBe(1)
    expect(c.totalHours).toBe(1.5)
    expect(c.payment).toBe(1.5 * RATE)
    expect(c.isCover).toBe(false)
  })

  it('credits an absent session with a real replacement to the replacement, at the replacement\'s own rate', () => {
    const classes = [makeClass()]
    const sessions = [{ class_id: 'c1', status: 'absent', replacement: teacherB }]
    // Each teacher has their own separately agreed rate for the same subject.
    const rates = { A: { Maths: RATE }, B: { Maths: 40 } }
    const groups = buildGroups(classes, sessions, {}, rates)

    const a = groupFor(groups, 'A')
    const b = groupFor(groups, 'B')
    expect(classIn(a, 'c1').sessionCount).toBe(0) // absent teacher earns nothing for this session
    expect(classIn(b, 'c1').sessionCount).toBe(1)
    expect(classIn(b, 'c1').isCover).toBe(true)
    expect(classIn(b, 'c1').payment).toBe(1.5 * 40) // replacement's own rate, not A's
  })

  it('does not pay anyone for an absent session with no replacement selected', () => {
    const classes = [makeClass()]
    const sessions = [{ class_id: 'c1', status: 'absent', replacement: null }]
    const groups = buildGroups(classes, sessions, {}, { A: { Maths: RATE } })

    expect(groups).toHaveLength(1) // only the seeded, unpaid normal-teacher row
    expect(classIn(groups[0], 'c1').sessionCount).toBe(0)
    expect(groups[0].totalPayment).toBe(0)
  })

  it('does not pay anyone for an absent session covered externally (replacement_note, no teacher record)', () => {
    const classes = [makeClass()]
    // Mirrors what the app sends when someone outside the system covers:
    // replacement_note is set, but the `replacement` join comes back null.
    const sessions = [{ class_id: 'c1', status: 'absent', replacement: null, replacement_note: 'Ahmad (ibu bapa)' }]
    const groups = buildGroups(classes, sessions, {}, { A: { Maths: RATE } })

    expect(classIn(groups[0], 'c1').sessionCount).toBe(0)
    expect(groups[0].totalPayment).toBe(0)
  })

  it('pays RM0 and flags rateMissing when no rate is agreed yet for that teacher+subject', () => {
    const classes = [makeClass()]
    const sessions = [{ class_id: 'c1', status: 'present', replacement: null }]
    const groups = buildGroups(classes, sessions, {}, {}) // no rates configured at all

    const subject = groups[0].subjects[0]
    expect(subject.rateMissing).toBe(true)
    expect(subject.ratePerHour).toBeNull()
    expect(classIn(groups[0], 'c1').payment).toBe(0)
    expect(groups[0].hasMissingRates).toBe(true)
  })

  it('attributes materials/expenses to the normal teacher only, never to a substitute', () => {
    const classes = [makeClass()]
    const sessions = [{ class_id: 'c1', status: 'absent', replacement: teacherB }]
    const expensesByClass = { c1: [{ id: 'e1', amount: '20', description: 'Kertas' }] }
    const groups = buildGroups(classes, sessions, expensesByClass, { A: { Maths: RATE }, B: { Maths: RATE } })

    const a = groupFor(groups, 'A')
    const b = groupFor(groups, 'B')
    expect(classIn(a, 'c1').expenseTotal).toBe(20) // normal teacher keeps the materials cost
    expect(classIn(b, 'c1').expenseTotal).toBe(0) // substitute doesn't inherit it
  })

  it('seeds a class with zero sessions this month under its normal teacher', () => {
    const classes = [makeClass()]
    const groups = buildGroups(classes, [], {}, { A: { Maths: RATE } })

    expect(groups).toHaveLength(1)
    const c = classIn(groups[0], 'c1')
    expect(c.sessionCount).toBe(0)
    expect(c.totalHours).toBe(0)
    expect(groups[0].totalPayment).toBe(0)
    expect(groups[0].hasMissingRates).toBe(false) // rate is set, just no sessions yet
  })

  it('skips classes with no assigned teacher entirely', () => {
    const classes = [makeClass({ teacher: null })]
    const sessions = [{ class_id: 'c1', status: 'present', replacement: null }]
    const groups = buildGroups(classes, sessions, {}, {})

    expect(groups).toHaveLength(0)
  })

  it('sorts teachers by name and subjects alphabetically within a teacher', () => {
    const classes = [
      makeClass({ id: 'c1', subject: 'Physics', teacher: teacherB }),
      makeClass({ id: 'c2', subject: 'Maths', teacher: teacherA }),
    ]
    const groups = buildGroups(classes, [], {}, {})

    expect(groups.map((g) => g.teacherName)).toEqual(['Aisha', 'Bala'])

    const withBothSubjects = buildGroups(
      [
        makeClass({ id: 'c1', subject: 'Physics', teacher: teacherA }),
        makeClass({ id: 'c2', subject: 'Maths', teacher: teacherA }),
      ],
      [],
      {},
      {}
    )
    expect(withBothSubjects[0].subjects.map((s) => s.subject)).toEqual(['Maths', 'Physics'])
  })
})
