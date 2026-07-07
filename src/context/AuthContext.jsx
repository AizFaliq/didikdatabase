import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null) // { full_name, role, teacher_id }
  const [loading, setLoading] = useState(true)

  // Load the profile row (role + name + linked staff record) for the logged-in user.
  async function loadProfile(userId) {
    if (!userId) return setProfile(null)
    const { data } = await supabase
      .from('profiles')
      .select('full_name, role, teacher_id')
      .eq('id', userId)
      .single()
    setProfile(data ?? null)
  }

  useEffect(() => {
    // 1. Read any existing session on first load.
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      loadProfile(data.session?.user?.id).finally(() => setLoading(false))
    })

    // 2. React to login / logout events for the rest of the app's life.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      loadProfile(session?.user?.id)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    role: profile?.role ?? null,
    loading,
    signIn: (email, password) =>
      supabase.auth.signInWithPassword({ email, password }),
    signOut: () => supabase.auth.signOut(),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// Convenience hook so components can call useAuth() instead of useContext.
export const useAuth = () => useContext(AuthContext)
