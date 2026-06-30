import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error } = await signIn(email, password)
    setBusy(false)
    if (error) setError(error.message)
    else navigate('/') // AuthContext picks up the new session; go to dashboard
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="brand"><span className="dot" />Centre</div>
        <p className="auth-sub">Sign in to manage your tuition centre.</p>

        {error && <div className="auth-err">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} required
              onChange={(e) => setEmail(e.target.value)} placeholder="you@centre.com" />
          </div>
          <div className="field">
            <label>Password</label>
            <input type="password" value={password} required
              onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </div>
          <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="auth-sub" style={{ marginTop: 18, fontSize: 12.5 }}>
          No account yet? Create users in Supabase → Authentication → Users.
        </p>
      </div>
    </div>
  )
}
