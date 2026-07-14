import { describe, it, expect } from 'vitest'
import { parseEmailRegistration } from './parseRegistration'

const SAMPLE = `Pendaftaran Murid Baharu
No. Invois: REG-715072 • Tarikh: 14/07/2026
Maklumat Pelajar

Nama Penuh\tAhmad Test Bin Ali
Nama Sekolah\tSK Seksyen 7 Shah Alam
Darjah/Tingkatan\tDarjah 1
Tarikh Mula Tuisyen\t01/08/2026
Subjek Dipilih\tBahasa Melayu
Maklumat Bapa

Nama\tAli Bin Hassan
No. Telefon\t013-3948573
E-mel\tali@example.com
Maklumat Ibu

Nama\tSiti Binti Osman
No. Telefon\t011-28349583
E-mel\tsiti@example.com
Alamat Kediaman

No 1, Jalan Test, Seksyen 7, Shah Alam

Yuran

Yuran Bulanan\tRM 50.00
Yuran Pendaftaran\tRM 100.00
Jumlah Perlu Bayar\tRM 150.00`

describe('parseEmailRegistration', () => {
  it('parses the student, both parents, address, subject, and fees correctly', () => {
    const { fields, subjects, matched, fees } = parseEmailRegistration(SAMPLE)

    expect(fields.name).toBe('Ahmad Test Bin Ali')
    expect(fields.school).toBe('SK Seksyen 7 Shah Alam')
    expect(fields.standard).toBe('Darjah 1')
    expect(fields.age).toBe('7') // Darjah 1 -> age 7
    expect(fields.start_date).toBe('2026-08-01')
    expect(fields.address).toBe('No 1, Jalan Test, Seksyen 7, Shah Alam')

    expect(fields.father_name).toBe('Ali Bin Hassan')
    expect(fields.father_phone).toBe('013-3948573')
    expect(fields.father_email).toBe('ali@example.com')

    expect(fields.mother_name).toBe('Siti Binti Osman')
    expect(fields.mother_phone).toBe('011-28349583')
    expect(fields.mother_email).toBe('siti@example.com')

    expect(subjects).toEqual(['Bahasa Melayu'])
    expect(fees).toEqual({ monthly: 'RM 50.00', registration: 'RM 100.00', total: 'RM 150.00' })
    expect(matched).toBeGreaterThan(0)
  })

  it('does not confuse father and mother fields sharing the same "Nama"/"No. Telefon"/"E-mel" labels', () => {
    const { fields } = parseEmailRegistration(SAMPLE)
    expect(fields.father_name).not.toBe(fields.mother_name)
    expect(fields.father_phone).not.toBe(fields.mother_phone)
    expect(fields.father_email).not.toBe(fields.mother_email)
  })

  it('returns matched = 0 for unrelated text', () => {
    const { matched } = parseEmailRegistration('just some random text\nwith no labels at all')
    expect(matched).toBe(0)
  })
})
