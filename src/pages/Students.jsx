import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { parseRegistration, parseEmailRegistration } from '../lib/parseRegistration'
import { STANDARDS } from '../lib/standards'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

// All fields, including the columns added in the Option B migration.
const BLANK = {
  name: '', age: '', standard: '', school: '', address: '', start_date: '',
  father_name: '', father_phone: '', father_email: '',
  mother_name: '', mother_phone: '', mother_email: '',
}

// Shows a parent's name with the phone number underneath (or a dash if empty).
function ParentCell({ name, phone }) {
  if (!name && !phone) return '—'
  return (
    <div>
      <div>{name || '—'}</div>
      {phone && <div style={{ color: 'var(--ink-soft)', fontSize: 12.5 }} className="tnum">{phone}</div>}
    </div>
  )
}

export default function Students() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('') // '' = both | 'Darjah' | 'Tingkatan'
  const [numberFilter, setNumberFilter] = useState('')     // '' = every number | '1'..'6'

  // Add-student modal has two tabs: manual entry vs paste-from-WhatsApp.
  const [tab, setTab] = useState('manual')       // 'manual' | 'paste'
  const [pasteText, setPasteText] = useState('')
  const [detected, setDetected] = useState(null) // { count, subjects } after a parse

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .order('name')
    if (error) alert(error.message)
    setRows(data || [])
    setLoading(false)
  }

  // Search matches name (case-insensitive substring). The level filter is
  // split into category (Darjah/Tingkatan) + number so either can be left on
  // "Semua" — e.g. category alone shows every Darjah regardless of number.
  const filteredRows = rows.filter((r) => {
    if (categoryFilter && numberFilter && r.standard !== `${categoryFilter} ${numberFilter}`) return false
    if (categoryFilter && !numberFilter && !r.standard?.startsWith(`${categoryFilter} `)) return false
    if (!categoryFilter && numberFilter && !r.standard?.endsWith(` ${numberFilter}`)) return false
    if (search.trim() && !r.name?.toLowerCase().includes(search.trim().toLowerCase())) return false
    return true
  })

  function openCreate() {
    setForm(BLANK)
    setEditingId(null)
    setTab('manual')
    setPasteText('')
    setDetected(null)
    setOpen(true)
  }

  function openEdit(s) {
    setForm({
      name: s.name ?? '',
      age: s.age ?? '',
      standard: s.standard ?? '',
      school: s.school ?? '',
      address: s.address ?? '',
      start_date: s.start_date ?? '',
      father_name: s.father_name ?? s.parent_name ?? '',
      father_phone: s.father_phone ?? s.parent_phone ?? '',
      father_email: s.father_email ?? '',
      mother_name: s.mother_name ?? '',
      mother_phone: s.mother_phone ?? '',
      mother_email: s.mother_email ?? '',
    })
    setEditingId(s.id)
    setOpen(true)
  }

  // Parse the pasted WhatsApp text, fill the form, then switch to the manual
  // tab so the admin can eyeball the result before saving.
  function detectFromPaste() {
    const { fields, subjects, matched } = parseRegistration(pasteText)
    if (matched === 0) {
      return alert("Tiada butiran dikesan dalam teks itu. Tampal keseluruhan mesej pendaftaran, termasuk label seperti \"Nama Penuh Pelajar:\".")
    }
    setForm({ ...BLANK, ...fields })
    setDetected({ count: matched, subjects })
    setTab('manual')
  }

  // Same idea, for the tabular e-mail registration format instead of the
  // WhatsApp message — different layout, so a different parser (fees aren't
  // a student-record field, just surfaced as a note in the banner below).
  function detectFromEmailPaste() {
    const { fields, subjects, matched, fees } = parseEmailRegistration(pasteText)
    if (matched === 0) {
      return alert('Tiada butiran dikesan dalam teks itu. Tampal keseluruhan e-mel pendaftaran.')
    }
    setForm({ ...BLANK, ...fields })
    setDetected({ count: matched, subjects, fees })
    setTab('manual')
  }

  async function save(e) {
    e.preventDefault()
    const payload = {
      name: form.name,
      age: form.age ? Number(form.age) : null,
      standard: form.standard || null,
      school: form.school || null,
      address: form.address || null,
      start_date: form.start_date || null,
      father_name: form.father_name || null,
      father_phone: form.father_phone || null,
      father_email: form.father_email || null,
      mother_name: form.mother_name || null,
      mother_phone: form.mother_phone || null,
      mother_email: form.mother_email || null,
      // keep legacy parent_* populated so older views still show a contact
      parent_name: form.father_name || form.mother_name || null,
      parent_phone: form.father_phone || form.mother_phone || null,
    }

    const { error } = editingId
      ? await supabase.from('students').update(payload).eq('id', editingId)
      : await supabase.from('students').insert(payload)

    if (error) return alert(error.message)
    setOpen(false)
    load()
  }

  async function remove(student) {
    if (!confirm(`Padam ${student.name}? Ini turut mengalih keluar pendaftaran mereka.`)) return
    const { error } = await supabase.from('students').delete().eq('id', student.id)
    if (error) {
      // 23503 = foreign key violation — this student still has invoices.
      // Billing history is deliberately protected from cascade-delete (see
      // schema.sql), so surface that as a clear message, not a raw DB error.
      if (error.code === '23503') {
        return alert(`Tidak boleh padam ${student.name} kerana masih ada invois berkaitan. Padam atau pindahkan invois mereka dahulu di halaman Bil.`)
      }
      return alert(error.message)
    }
    load()
  }

  const columns = [
    { key: 'name', label: 'Nama', render: (r) => <Link to={`/students/${r.id}`} style={{ color: 'var(--primary)', fontWeight: 500 }}>{r.name}</Link> },
    { key: 'standard', label: 'Darjah/Tingkatan', render: (r) => r.standard || (r.age ? `Umur ${r.age}` : '—') },
    { key: 'school', label: 'Sekolah', render: (r) => r.school || '—' },
    { key: 'father', label: 'Bapa', render: (r) => <ParentCell name={r.father_name || r.parent_name} phone={r.father_phone || r.parent_phone} /> },
    { key: 'mother', label: 'Ibu', render: (r) => <ParentCell name={r.mother_name} phone={r.mother_phone} /> },
  ]

  // Footer buttons differ per tab: either paste tab detects, manual tab saves.
  const footer =
    tab === 'paste' ? (
      <>
        <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn btn-primary" onClick={detectFromPaste}>Detect details →</button>
      </>
    ) : tab === 'paste-email' ? (
      <>
        <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn btn-primary" onClick={detectFromEmailPaste}>Detect details →</button>
      </>
    ) : (
      <>
        <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn btn-primary" form="student-form">{editingId ? 'Save changes' : 'Add student'}</button>
      </>
    )

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pelajar</h1>
          <p>
            {search.trim() || categoryFilter || numberFilter
              ? `${filteredRows.length} daripada ${rows.length} pelajar.`
              : `${rows.length} pelajar direkodkan.`}
          </p>
        </div>
        <button className="btn btn-primary" onClick={openCreate}>+ Add student</button>
      </div>

      <div className="card">
        <div className="card-body" style={{ padding: '14px 18px', display: 'flex', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }}>
          <input
            placeholder="Cari nama pelajar…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: '1 1 220px' }}
          />
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} style={{ maxWidth: 150 }}>
            <option value="">Darjah/Tingkatan</option>
            <option value="Darjah">Darjah</option>
            <option value="Tingkatan">Tingkatan</option>
          </select>
          <select value={numberFilter} onChange={(e) => setNumberFilter(e.target.value)} style={{ maxWidth: 110 }}>
            <option value="">Semua</option>
            {['1', '2', '3', '4', '5', '6'].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <DataTable
          columns={columns}
          rows={loading ? [] : filteredRows}
          emptyTitle={loading ? 'Memuatkan…' : (rows.length ? 'Tiada pelajar sepadan' : 'Tiada pelajar lagi')}
          emptyHint={loading ? '' : (rows.length ? 'Cuba carian atau penapis lain.' : 'Tambah pelajar pertama anda untuk bermula.')}
          actions={(r) => (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}>Edit</button>
              <button className="btn btn-ghost btn-sm btn-danger" onClick={() => remove(r)}>Delete</button>
            </>
          )}
        />
      </div>

      {open && (
        <Modal title={editingId ? 'Edit Pelajar' : 'Tambah Pelajar'} onClose={() => setOpen(false)} footer={footer}>
          {/* Tab switcher only when adding a new student. */}
          {!editingId && (
            <div className="seg">
              <button className={tab === 'manual' ? 'on' : ''} onClick={() => setTab('manual')}>Masukan Manual</button>
              <button className={tab === 'paste' ? 'on' : ''} onClick={() => setTab('paste')}>Tampal dari WhatsApp</button>
              <button className={tab === 'paste-email' ? 'on' : ''} onClick={() => setTab('paste-email')}>Tampal dari E-mel</button>
            </div>
          )}

          {/* PASTE TAB (WhatsApp) */}
          {tab === 'paste' && (
            <div>
              <p className="paste-note" style={{ marginTop: 0 }}>
                Tampal keseluruhan mesej pendaftaran dari WhatsApp. Kami akan mengesan butiran
                pelajar secara automatik — anda boleh semak dan edit sebelum menyimpan.
              </p>
              <textarea
                rows="10"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'PENDAFTARAN TUISYEN 2026\n- Nama Penuh Pelajar: ...\n- Darjah: ...\n- Nama Sekolah: ...\n- Nama Bapa: ...\n- No. Tel Bapa: ...'}
              />
            </div>
          )}

          {/* PASTE TAB (e-mel — a different, tabular registration layout) */}
          {tab === 'paste-email' && (
            <div>
              <p className="paste-note" style={{ marginTop: 0 }}>
                Tampal keseluruhan e-mel pendaftaran. Kami akan mengesan butiran pelajar secara
                automatik — anda boleh semak dan edit sebelum menyimpan.
              </p>
              <textarea
                rows="14"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Pendaftaran Murid Baharu\nMaklumat Pelajar\n\nNama Penuh\t...\nNama Sekolah\t...\nDarjah/Tingkatan\t...'}
              />
            </div>
          )}

          {/* MANUAL TAB (also where a detected paste lands for review) */}
          {tab === 'manual' && (
            <form id="student-form" onSubmit={save}>
              {detected && (
                <div className="paste-banner">
                  {detected.count} medan dikesan. Sila semak di bawah, kemudian simpan.
                  {detected.subjects.length > 0 && (
                    <div style={{ marginTop: 6, fontWeight: 400 }}>
                      Subjek dijumpai: {detected.subjects.join(', ')} — cipta subjek ini sebagai kelas dan
                      daftarkan pelajar dari halaman Pendaftaran (subjek tidak disimpan pada rekod pelajar).
                    </div>
                  )}
                  {detected.fees && (
                    <div style={{ marginTop: 6, fontWeight: 400 }}>
                      Yuran dijumpai: {[
                        detected.fees.monthly && `Bulanan ${detected.fees.monthly}`,
                        detected.fees.registration && `Pendaftaran ${detected.fees.registration}`,
                        detected.fees.total && `Jumlah ${detected.fees.total}`,
                      ].filter(Boolean).join(', ')} — rekod ini perlu ditambah secara berasingan di halaman Bil (yuran tidak disimpan pada rekod pelajar).
                    </div>
                  )}
                </div>
              )}

              <div className="field">
                <label>Nama penuh</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field-row">
                <div className="field">
                  <label>Darjah / Tingkatan</label>
                  <select value={form.standard} onChange={(e) => setForm({ ...form, standard: e.target.value })}>
                    <option value="">Pilih…</option>
                    {form.standard && !STANDARDS.includes(form.standard) && (
                      <option value={form.standard}>{form.standard}</option>
                    )}
                    {STANDARDS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Umur</label>
                  <input type="number" min="3" max="25" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
                </div>
              </div>
              <div className="field-row">
                <div className="field">
                  <label>Sekolah</label>
                  <input value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} />
                </div>
                <div className="field">
                  <label>Tarikh mula</label>
                  <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
                </div>
              </div>
              <div className="field">
                <label>Alamat rumah</label>
                <textarea rows="2" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>

              <div className="form-divider">Bapa</div>
              <div className="field">
                <label>Nama</label>
                <input value={form.father_name} onChange={(e) => setForm({ ...form, father_name: e.target.value })} />
              </div>
              <div className="field-row">
                <div className="field">
                  <label>Telefon</label>
                  <input value={form.father_phone} onChange={(e) => setForm({ ...form, father_phone: e.target.value })} />
                </div>
                <div className="field">
                  <label>E-mel</label>
                  <input type="email" value={form.father_email} onChange={(e) => setForm({ ...form, father_email: e.target.value })} />
                </div>
              </div>

              <div className="form-divider">Ibu</div>
              <div className="field">
                <label>Nama</label>
                <input value={form.mother_name} onChange={(e) => setForm({ ...form, mother_name: e.target.value })} />
              </div>
              <div className="field-row">
                <div className="field">
                  <label>Telefon</label>
                  <input value={form.mother_phone} onChange={(e) => setForm({ ...form, mother_phone: e.target.value })} />
                </div>
                <div className="field">
                  <label>E-mel</label>
                  <input type="email" value={form.mother_email} onChange={(e) => setForm({ ...form, mother_email: e.target.value })} />
                </div>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  )
}
