import { describe, it, expect } from 'vitest'
import { parseTeacherApplication } from './parseTeacherApplication'

const SAMPLE = `Permohonan Jawatan Baharu
No. Rujukan: TCH-435198
Nama Penuh\tTest Guru Aminah
E-mel\tguru@example.com
No. Telefon\t019-8887766
Jawatan Dipohon\tGuru Tuisyen
Kelayakan Tertinggi\tIjazah Sarjana Muda
Pengalaman Mengajar\t1 tahun
Subjek/Kemahiran\tMatematik
Fail Resume\tdummy-resume.pdf (44 Bytes)
Surat Iringan\t(Tiada surat iringan disertakan)`

describe('parseTeacherApplication', () => {
  it('parses name, email, phone, and subjects', () => {
    const { fields, subjects, matched } = parseTeacherApplication(SAMPLE)
    expect(fields.name).toBe('Test Guru Aminah')
    expect(fields.email).toBe('guru@example.com')
    expect(fields.phone).toBe('019-8887766')
    expect(subjects).toEqual(['Matematik'])
    expect(matched).toBeGreaterThan(0)
  })

  it('surfaces everything else (qualification, experience, resume, cover letter) as notes instead of discarding it', () => {
    const { notes } = parseTeacherApplication(SAMPLE)
    const byLabel = Object.fromEntries(notes.map((n) => [n.label, n.value]))
    expect(byLabel['Jawatan Dipohon']).toBe('Guru Tuisyen')
    expect(byLabel['Kelayakan Tertinggi']).toBe('Ijazah Sarjana Muda')
    expect(byLabel['Pengalaman Mengajar']).toBe('1 tahun')
    expect(byLabel['Fail Resume']).toBe('dummy-resume.pdf (44 Bytes)')
    expect(byLabel['Surat Iringan']).toBe('(Tiada surat iringan disertakan)')
  })

  it('returns matched = 0 for unrelated text', () => {
    const { matched } = parseTeacherApplication('just some random text\nwith no labels at all')
    expect(matched).toBe(0)
  })
})
