// Turns a pasted WhatsApp tuition-registration message into student form fields.
// Tolerant of the usual mess: leading dashes/bullets, extra spaces, Malay or
// English labels, empty fields, and the occasional typo (e.g. double @ in email).

// Lowercase a label and strip punctuation so "No. Tel Bapa" == "no tel bapa".
function normLabel(s) {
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
function cleanEmail(v) {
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
