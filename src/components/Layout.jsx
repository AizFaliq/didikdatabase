import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const NAV = [
  { to: '/',            label: 'Papan Pemuka', ico: '◧' },
  { to: '/students',    label: 'Pelajar',      ico: '☺' },
  { to: '/teachers',    label: 'Guru',         ico: '✦' },
  { to: '/administrators', label: 'Pentadbiran', ico: '⚙' },
  { to: '/classes',     label: 'Kelas',        ico: '▤' },
  { to: '/enrollments', label: 'Pendaftaran',  ico: '⇄' },
  { to: '/attendance',  label: 'Kehadiran',    ico: '✓' },
  { to: '/monthly-classes', label: 'Kelas Bulanan', ico: '⏱' },
  { to: '/billing',     label: 'Bil',          ico: '＄' },
]

// Routes a user (teacher-role login) can reach — everything else (including
// deep links typed into the address bar) bounces back to Attendance. This is
// a UX convenience; the real enforcement is in the database's RLS policies.
const TEACHER_ROUTES = ['/attendance', '/monthly-classes']

export default function Layout() {
  const { profile, signOut } = useAuth()
  const location = useLocation()

  const isTeacher = profile?.role === 'teacher'
  if (isTeacher && !TEACHER_ROUTES.includes(location.pathname)) {
    return <Navigate to="/attendance" replace />
  }
  const visibleNav = isTeacher ? NAV.filter((item) => TEACHER_ROUTES.includes(item.to)) : NAV

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><img src="/logo.png" alt="" className="brand-logo" />Centre</div>
        <nav className="nav">
          {visibleNav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'}>
              <span className="ico">{item.ico}</span>
              <span className="txt">{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="who">{profile?.full_name || 'Telah log masuk'}</div>
          <div className="role">{profile?.role || 'kakitangan'}</div>
          <button className="btn btn-ghost btn-sm" style={{ marginTop: 8, paddingLeft: 0 }} onClick={signOut}>
            Sign out
          </button>
        </div>
      </aside>
      <main className="main">
        {/* Child routes render here */}
        <Outlet />
      </main>
    </div>
  )
}
