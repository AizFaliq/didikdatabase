// Turns a pasted teacher-application e-mail (tabular "Label<tab/spaces>Value"
// layout, no sections needed — unlike the student registration e-mail,
// nothing here is ambiguous without context) into Teachers form fields.
import { normLabel, cleanEmail } from './parseRegistration'

// Returns { fields, subjects, matched, notes }. `fields` only ever has what
// the `teachers` table actually stores (name/email/phone); `subjects` feeds
// the subject+rate rows editor. Everything else in the application — position
// applied for, qualification, experience, resume filename, cover letter —
// isn't a teachers column, so it's collected into `notes` and surfaced to
// the admin in the review banner instead of silently discarded.
export function parseTeacherApplication(text) {
  const fields = { name: '', email: '', phone: '' }
  let subjects = []
  let matched = 0
  const notes = []

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue

    // Label/value pairs are tab-separated (or multiple spaces, depending on
    // how the source formatting survives copy-paste) — not colon-separated,
    // so lines like "No. Rujukan: TCH-435198" or the title line naturally
    // don't match and get skipped.
    const pair = line.match(/^(.*?)(?:\t+| {2,})(.+)$/)
    if (!pair) continue
    const originalLabel = pair[1].trim()
    const label = normLabel(originalLabel)
    const value = pair[2].trim()
    if (!value) continue

    if (label.includes('nama penuh')) { fields.name = value; matched++; continue }
    if (label.includes('mel')) { fields.email = cleanEmail(value); matched++; continue }
    if (label.includes('telefon')) { fields.phone = value.replace(/\s+/g, ''); matched++; continue }
    if (label.includes('subjek') || label.includes('kemahiran')) {
      subjects = value.split(/[,&/]|\band\b|\bdan\b/i).map((s) => s.trim()).filter(Boolean)
      matched++
      continue
    }

    notes.push({ label: originalLabel, value })
    matched++
  }

  return { fields, subjects, matched, notes }
}
