// Turns a pasted WhatsApp tuition-registration message into student form fields.
// Tolerant of the usual mess: leading dashes/bullets, extra spaces, Malay or
// English labels, empty fields, and the occasional typo (e.g. double @ in email).

// Lowercase a label and strip punctuation so "No. Tel Bapa" == "no tel bapa".
// Exported for reuse by other "paste a real-world message" parsers (e.g.
// parseTeacherApplication.js) that want the same tolerant label matching.
export function normLabel(s) {
  return s.toLowerCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim()
}

// Malay + English month names -> month number.
const MONTHS = {
  jan: 1, januari: 1, feb: 2, februari: 2, mac: 3, march: 3, apr: 4, april: 4,
  mei: 5, may: 5, jun: 6, june: 6, jul: 7, julai: 7, july: 7,
  ogos: 8, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  okt: 10, oct: 10, october: 10, oktober: 10, nov: 11, november: 11,
  dis: 12, dec: 12, disember: 12, december: 12,
}

// Fix a doubled "@" like saharuddin@7384@gmail.com -> saharuddin7384@gmail.com
export function cleanEmail(v) {
  const parts = v.trim().split('@').filter(Boolean)
  if (parts.length <= 2) return v.trim()
  const domain = parts.pop()
  return parts.join('') + '@' + domain
}

// "Awal Januari 2026" -> "2026-01-05". Best-effort; returns '' if unsure so the
// admin just fills the date picker themselves rather than getting a wrong value.
function parseDate(v) {
  const t = v.toLowerCase()
  let month = null
  for (const key of Object.keys(MONTHS)) {
    if (t.includes(key)) { month = MONTHS[key]; break }
  }
  const year = (t.match(/(20\d{2})/) || [])[1]
  if (!month || !year) return ''
  let day = 1
  if (t.includes('awal')) day = 5           // early
  else if (t.includes('pertengahan')) day = 15  // mid
  else if (t.includes('hujung') || t.includes('akhir')) day = 25 // end
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// Decide which form field a label maps to. Most specific labels first so
// "Nama Sekolah" / "Nama Bapa" don't get grabbed by the generic "Nama".
function fieldFor(l) {
  if (l.includes('nama sekolah')) return 'school'
  if (l.includes('nama bapa') || l.includes('nama ayah')) return 'father_name'
  if (l.includes('nama ibu')) return 'mother_name'
  if (l.includes('nama penuh pelajar') || l.includes('nama pelajar') || l.includes('nama penuh')) return 'name'
  if (l.includes('tel bapa') || l.includes('telefon bapa') || l.includes('phone bapa')) return 'father_phone'
  if (l.includes('tel ibu') || l.includes('telefon ibu') || l.includes('phone ibu')) return 'mother_phone'
  if (l.includes('emel bapa') || l.includes('email bapa')) return 'father_email'
  if (l.includes('emel ibu') || l.includes('email ibu')) return 'mother_email'
  if (l.includes('darjah') || l.includes('tahun')) return 'darjah'
  if (l.includes('tingkatan')) return 'tingkatan'
  if (l.includes('sekolah') || l.includes('school')) return 'school'
  if (l.includes('subjek') || l.includes('subject')) return 'subjects'
  if (l.includes('tarikh mula') || l.includes('start date')) return 'start_date'
  if (l.includes('alamat') || l.includes('address')) return 'address'
  if (l.includes('nama') || l.includes('name')) return 'name'   // generic, last
  return null
}

// Returns { fields, subjects, matched } — matched = how many fields were filled,
// so the UI can warn if the paste didn't look like a registration at all.
export function parseRegistration(text) {
  const fields = {
    name: '', age: '', standard: '', school: '', address: '', start_date: '',
    father_name: '', father_phone: '', father_email: '',
    mother_name: '', mother_phone: '', mother_email: '',
  }
  let subjects = []
  let matched = 0

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s\-–—•*·]+/, '').trim() // strip bullet/dash
    const idx = line.indexOf(':')
    if (idx === -1) continue
    const label = normLabel(line.slice(0, idx))
    const value = line.slice(idx + 1).trim()
    if (!value) continue

    const field = fieldFor(label)
    if (!field) continue
    matched++

    switch (field) {
      case 'darjah': {
        // e.g. "5 thn 2026" -> Darjah 5, age ~11 (Darjah 1 = age 7)
        const n = (value.match(/\d+/) || [])[0]
        fields.standard = n ? `Darjah ${n}` : value
        if (n) fields.age = String(Number(n) + 6)
        break
      }
      case 'tingkatan': {
        // e.g. "4" -> Tingkatan 4, age ~16 (Form 1 = age 13)
        const n = (value.match(/\d+/) || [])[0]
        if (n) { fields.standard = `Tingkatan ${n}`; fields.age = String(Number(n) + 12) }
        break
      }
      case 'subjects':
        subjects = value.split(/[,&]|\band\b|\bdan\b/i).map((s) => s.trim()).filter(Boolean)
        break
      case 'start_date':
        fields.start_date = parseDate(value)
        break
      case 'father_email':
      case 'mother_email':
        fields[field] = cleanEmail(value)
        break
      case 'father_phone':
      case 'mother_phone':
        fields[field] = value.replace(/\s+/g, '')
        break
      default:
        fields[field] = value
    }
  }

  return { fields, subjects, matched }
}

// ============================================================
// Email-format registration (a tabular "Label<tab/spaces>Value" layout,
// grouped under section headers like "Maklumat Bapa"/"Maklumat Ibu" — quite
// different from the WhatsApp message above, so parsed separately rather
// than forcing one parser to handle both delimiter styles.
// ============================================================

const EMAIL_SECTIONS = {
  'maklumat pelajar': 'pelajar',
  'maklumat bapa': 'bapa',
  'maklumat ibu': 'ibu',
  'alamat kediaman': 'alamat',
  yuran: 'yuran',
}

// "01/08/2026" -> "2026-08-01". Unlike the WhatsApp format's fuzzy dates,
// this one is an exact day/month/year, so no guessing needed.
function parseDMY(v) {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (!m) return ''
  const [, d, mo, y] = m
  return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
}

// Returns { fields, subjects, matched, fees } — fees (if any "Yuran" section
// was found) is { monthly?, registration?, total? } as plain display
// strings; it's surfaced to the admin as a note but never saved to the
// student record (there's no fee column on `students`; that's Billing's job).
export function parseEmailRegistration(text) {
  const fields = {
    name: '', age: '', standard: '', school: '', address: '', start_date: '',
    father_name: '', father_phone: '', father_email: '',
    mother_name: '', mother_phone: '', mother_email: '',
  }
  let subjects = []
  let fees = null
  let matched = 0
  let section = null

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue

    const sectionKey = normLabel(line).replace(/\//g, ' ')
    if (sectionKey in EMAIL_SECTIONS) {
      section = EMAIL_SECTIONS[sectionKey]
      continue
    }

    // The address itself is a bare line (no label) right after its header.
    if (section === 'alamat') {
      fields.address = line
      matched++
      section = null
      continue
    }

    // Label/value pairs are tab-separated (or multiple spaces, depending on
    // how the source formatting survives copy-paste) — not colon-separated.
    const pair = line.match(/^(.*?)(?:\t+| {2,})(.+)$/)
    if (!pair) continue
    const label = normLabel(pair[1])
    const value = pair[2].trim()
    if (!value) continue

    if (section === 'yuran') {
      fees ||= {}
      if (label.includes('yuran bulanan')) fees.monthly = value
      else if (label.includes('yuran pendaftaran')) fees.registration = value
      else if (label.includes('jumlah perlu bayar')) fees.total = value
      continue
    }

    if (label.includes('nama penuh')) { fields.name = value; matched++; continue }
    if (label.includes('nama sekolah')) { fields.school = value; matched++; continue }
    if (label.includes('darjah') || label.includes('tingkatan')) {
      fields.standard = value
      const n = (value.match(/\d+/) || [])[0]
      if (n) fields.age = String(Number(n) + (/tingkatan/i.test(value) ? 12 : 6))
      matched++
      continue
    }
    if (label.includes('tarikh mula')) { fields.start_date = parseDMY(value); matched++; continue }
    if (label.includes('subjek')) {
      subjects = value.split(/[,&]|\band\b|\bdan\b/i).map((s) => s.trim()).filter(Boolean)
      matched++
      continue
    }

    // "Nama"/"No. Telefon"/"E-mel" repeat under both Bapa and Ibu sections —
    // only the current section tells them apart.
    if (section === 'bapa') {
      if (label === 'nama') { fields.father_name = value; matched++ }
      else if (label.includes('telefon')) { fields.father_phone = value.replace(/\s+/g, ''); matched++ }
      else if (label.includes('mel')) { fields.father_email = cleanEmail(value); matched++ }
    } else if (section === 'ibu') {
      if (label === 'nama') { fields.mother_name = value; matched++ }
      else if (label.includes('telefon')) { fields.mother_phone = value.replace(/\s+/g, ''); matched++ }
      else if (label.includes('mel')) { fields.mother_email = cleanEmail(value); matched++ }
    }
  }

  return { fields, subjects, matched, fees }
}
