import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import DataTable from '../components/DataTable'
import Modal from '../components/Modal'
import StatusPill from '../components/StatusPill'

const RM = (n) => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2 })
const INVOICE_BLANK = { student_id: '', amount: '', description: '', due_date: '' }

export default function Billing() {
  const [rows, setRows] = useState([])
  const [students, setStudents] = useState([])
  const [invoiceModal, setInvoiceModal] = useState(false)
  const [invoiceForm, setInvoiceForm] = useState(INVOICE_BLANK)
  const [payTarget, setPayTarget] = useState(null) // invoice we're recording a payment for
  const [payForm, setPayForm] = useState({ amount: '', method: 'cash' })

  useEffect(() => { load() }, [])

  async function load() {
    // Invoices with the student's name attached (FK join).
    const { data } = await supabase
      .from('invoices')
      .select('*, student:students ( name )')
      .order('created_at', { ascending: false })
    setRows(data || [])

    const { data: s } = await supabase.from('students').select('id, name').order('name')
    setStudents(s || [])
  }

  // --- create invoice ---
  function openInvoice() { setInvoiceForm(INVOICE_BLANK); setInvoiceModal(true) }
  async function saveInvoice(e) {
    e.preventDefault()
    const payload = {
      student_id: invoiceForm.student_id,
      amount: Number(invoiceForm.amount),
      description: invoiceForm.description,
      due_date: invoiceForm.due_date || null,
      status: 'unpaid',
    }
    const { error } = await supabase.from('invoices').insert(payload)
    if (error) return alert(error.message)
    setInvoiceModal(false)
    load()
  }

  async function removeInvoice(inv) {
    if (!confirm('Delete this invoice and its payments?')) return
    await supabase.from('invoices').delete().eq('id', inv.id)
    load()
  }

  // --- record payment ---
  function openPayment(inv) {
    setPayTarget(inv)
    setPayForm({ amount: inv.amount, method: 'cash' }) // default to full amount
  }
  async function savePayment(e) {
    e.preventDefault()
    // 1. Insert the payment row (FK -> invoices.id).
    const { error: payErr } = await supabase.from('payments').insert({
      invoice_id: payTarget.id,
      amount: Number(payForm.amount),
      method: payForm.method,
    })
    if (payErr) return alert(payErr.message)

    // 2. Mark the invoice paid. (MVP treats any recorded payment as settling it;
    //    partial-payment logic is noted as a post-MVP improvement.)
    const { error: invErr } = await supabase
      .from('invoices')
      .update({ status: 'paid' })
      .eq('id', payTarget.id)
    if (invErr) return alert(invErr.message)

    setPayTarget(null)
    load()
  }

  const columns = [
    { key: 'student', label: 'Student', render: (r) => r.student?.name || '—' },
    { key: 'description', label: 'Description', render: (r) => r.description || '—' },
    { key: 'amount', label: 'Amount', numeric: true, render: (r) => RM(r.amount) },
    { key: 'due_date', label: 'Due', render: (r) => r.due_date || '—' },
    { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
  ]

  return (
    <>
      <div className="page-head">
        <div><h1>Billing</h1><p>{rows.length} invoice{rows.length === 1 ? '' : 's'}.</p></div>
        <button className="btn btn-primary" onClick={openInvoice}>+ Create invoice</button>
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          rows={rows}
          emptyTitle="No invoices yet"
          emptyHint="Create an invoice for a student to track fees."
          actions={(r) => (
            <>
              {r.status === 'unpaid' && (
                <button className="btn btn-ghost btn-sm" onClick={() => openPayment(r)}>Record payment</button>
              )}
              <button className="btn btn-ghost btn-sm btn-danger" onClick={() => removeInvoice(r)}>Delete</button>
            </>
          )}
        />
      </div>

      {/* Create invoice */}
      {invoiceModal && (
        <Modal
          title="Create invoice"
          onClose={() => setInvoiceModal(false)}
          footer={
            <>
              <button className="btn" onClick={() => setInvoiceModal(false)}>Cancel</button>
              <button className="btn btn-primary" form="invoice-form">Create invoice</button>
            </>
          }
        >
          <form id="invoice-form" onSubmit={saveInvoice}>
            <div className="field">
              <label>Student</label>
              <select required value={invoiceForm.student_id} onChange={(e) => setInvoiceForm({ ...invoiceForm, student_id: e.target.value })}>
                <option value="">Select a student…</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Description</label>
              <input value={invoiceForm.description} placeholder="March tuition fees"
                onChange={(e) => setInvoiceForm({ ...invoiceForm, description: e.target.value })} />
            </div>
            <div className="field-row">
              <div className="field">
                <label>Amount (RM)</label>
                <input type="number" min="0" step="0.01" required value={invoiceForm.amount}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label>Due date</label>
                <input type="date" value={invoiceForm.due_date}
                  onChange={(e) => setInvoiceForm({ ...invoiceForm, due_date: e.target.value })} />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* Record payment */}
      {payTarget && (
        <Modal
          title="Record payment"
          onClose={() => setPayTarget(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPayTarget(null)}>Cancel</button>
              <button className="btn btn-primary" form="payment-form">Save payment</button>
            </>
          }
        >
          <p style={{ marginTop: 0, color: 'var(--ink-soft)' }}>
            {payTarget.student?.name} · {payTarget.description || 'Invoice'} · {RM(payTarget.amount)}
          </p>
          <form id="payment-form" onSubmit={savePayment}>
            <div className="field-row">
              <div className="field">
                <label>Amount (RM)</label>
                <input type="number" min="0" step="0.01" required value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
              </div>
              <div className="field">
                <label>Method</label>
                <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                  <option value="cash">Cash</option>
                  <option value="transfer">Bank transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
