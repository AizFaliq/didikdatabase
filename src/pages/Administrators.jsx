import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'

const BLANK = { name: '', email: '', phone: '', role: '' }

export default function Administrators() {
  const [rows, setRows] = useState([])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [editingId, setEditingId] = useState(null)

  useEffect(() => { load() }, [])

  async function load() {
    const { data, error } = await supabase.from('administrators').select('*').order('name')
    if (error) alert(error.message)
    setRows(data || [])
  }

  function openCreate() { setForm(BLANK); setEditingId(null); setOpen(true) }
  function openEdit(a) {
    setForm({ name: a.name ?? '', email: a.email ?? '', phone: a.phone ?? '', role: a.role ?? '' })
    setEditingId(a.id)
    setOpen(true)
  }

  async function save(e) {
    e.preventDefault()
    const payload = { name: form.name, email: form.email, phone: form.phone, role: form.role }

    const { error } = editingId
      ? await supabase.from('administrators').update(payload).eq('id', editingId)
      : await supabase.from('administrators').insert(payload)

    if (error) return alert(error.message)
    setOpen(false)
    load()
  }

  async function remove(a) {
    if (!confirm(`Padam ${a.name}?`)) return
    const { error } = await supabase.from('administrators').delete().eq('id', a.id)
    if (error) return alert(error.message)
    load()
  }

  const columns = [
    { key: 'name', label: 'Nama' },
    { key: 'role', label: 'Peranan' },
    { key: 'email', label: 'E-mel' },
    { key: 'phone', label: 'Telefon' },
  ]

  return (
    <>
      <div className="page-head">
        <div><h1>Pentadbiran</h1><p>{rows.length} kakitangan pentadbiran.</p></div>
        <button className="btn btn-primary" onClick={openCreate}>+ Add administrator</button>
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          rows={rows}
          emptyTitle="Tiada kakitangan pentadbiran lagi"
          emptyHint="Tambah seorang kakitangan pentadbiran untuk bermula."
          actions={(r) => (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => openEdit(r)}>Edit</button>
              <button className="btn btn-ghost btn-sm btn-danger" onClick={() => remove(r)}>Delete</button>
            </>
          )}
        />
      </div>

      {open && (
        <Modal
          title={editingId ? 'Edit Kakitangan Pentadbiran' : 'Tambah Kakitangan Pentadbiran'}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="administrator-form">{editingId ? 'Save changes' : 'Add administrator'}</button>
            </>
          }
        >
          <form id="administrator-form" onSubmit={save}>
            <div className="field">
              <label>Nama</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="field">
              <label>Peranan <span style={{ fontWeight: 400 }}>(cth. Pengurus, Akauntan, Penyambut Tetamu)</span></label>
              <input required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>E-mel</label>
                <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="field">
                <label>Telefon</label>
                <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
