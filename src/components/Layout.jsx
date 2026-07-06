import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const NAV = [
  { to: '/',            label: 'Dashboard',   ico: '◧' },
  { to: '/students',    label: 'Students',    ico: '☺' },
  { to: '/teachers',    label: 'Teachers',    ico: '✦' },
  { to: '/classes',     label: 'Classes',     ico: '▤' },
  { to: '/enrollments', label: 'Enrollments', ico: '⇄' },
  { to: '/attendance',  label: 'Attendance',  ico: '✓' },
  { to: '/billing',     label: 'Billing',     ico: '＄' },
]

export default function Layout() {
  const { profile, signOut } = useAuth()
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><img src="/logo.png" alt="" className="brand-logo" />Centre</div>
        <nav className="nav">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'}>
              <span className="ico">{item.ico}</span>
              <span className="txt">{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="who">{profile?.full_name || 'Signed in'}</div>
          <div className="role">{profile?.role || 'staff'}</div>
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
