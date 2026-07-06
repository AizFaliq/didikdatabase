import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

// Gate for routes that require a logged-in user.
export default function ProtectedRoute({ children }) {
  const { session, loading } = useAuth()

  if (loading) return <div className="auth-wrap">Memuatkan…</div>
  if (!session) return <Navigate to="/login" replace />
  return children
}
