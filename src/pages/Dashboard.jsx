import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { supabase } from '../lib/supabaseClient'
import StatCard from '../components/StatCard'

const RM = (n) => 'RM ' + Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2 })

export default function Dashboard() {
  const [stats, setStats] = useState({ students: 0, classes: 0, revenue: 0, unpaid: 0 })
  const [chart, setChart] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadStats() }, [])

  async function loadStats() {
    setLoading(true)

    // Counts use head:true + count:'exact' so we don't pull rows we don't need.
    const [studentsRes, classesRes, paidRes, unpaidRes] = await Promise.all([
      supabase.from('students').select('*', { count: 'exact', head: true }),
      supabase.from('classes').select('*', { count: 'exact', head: true }),
      // Monthly revenue = payments recorded this calendar month.
      supabase.from('payments').select('amount, paid_at').gte('paid_at', monthStart()),
      supabase.from('invoices').select('amount').eq('status', 'unpaid'),
    ])

    const revenue = (paidRes.data || []).reduce((sum, p) => sum + Number(p.amount), 0)
    const unpaid = (unpaidRes.data || []).reduce((sum, i) => sum + Number(i.amount), 0)

    setStats({
      students: studentsRes.count ?? 0,
      classes: classesRes.count ?? 0,
      revenue,
      unpaid,
    })

    setChart(buildMonthlySeries(paidRes.data || []))
    setLoading(false)
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Papan Pemuka</h1>
          <p>Gambaran ringkas pusat tuisyen anda sekarang.</p>
        </div>
      </div>

      <div className="stat-grid">
        <StatCard label="Jumlah Pelajar" value={loading ? '—' : stats.students} sub="Rekod berdaftar" />
        <StatCard label="Kelas Aktif" value={loading ? '—' : stats.classes} sub="Kelas dijadualkan" />
        <StatCard label="Hasil Bulan Ini" value={loading ? '—' : RM(stats.revenue)} sub="Bayaran diterima" accent="paid" />
        <StatCard label="Invois Belum Dibayar" value={loading ? '—' : RM(stats.unpaid)} sub="Baki tertunggak" accent="unpaid" />
      </div>

      <div className="card">
        <div className="card-head"><h3>Bayaran diterima — 6 bulan lepas</h3></div>
        <div style={{ padding: '18px 14px 8px', height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart}>
              <CartesianGrid vertical={false} stroke="#eef1f6" />
              <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke="#5b6779" />
              <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="#5b6779" width={48} />
              <Tooltip formatter={(v) => RM(v)} cursor={{ fill: '#f5f7fa' }} />
              <Bar dataKey="total" fill="#2e4a8b" radius={[5, 5, 0, 0]} maxBarSize={46} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </>
  )
}

// --- small date helpers ---
function monthStart() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
}

// Bucket payments into the last 6 months for the chart.
function buildMonthlySeries(payments) {
  const months = []
  const now = new Date()
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, month: d.toLocaleString('ms', { month: 'short' }), total: 0 })
  }
  payments.forEach((p) => {
    const d = new Date(p.paid_at)
    const bucket = months.find((m) => m.key === `${d.getFullYear()}-${d.getMonth()}`)
    if (bucket) bucket.total += Number(p.amount)
  })
  return months
}
