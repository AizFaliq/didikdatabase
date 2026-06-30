import { createClient } from '@supabase/supabase-js'

// Vite exposes env vars prefixed with VITE_ to the browser.
// These come from .env.local (local dev) or Vercel env vars (prod).
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  // Fail loudly during dev rather than getting cryptic network errors later.
  console.error('Missing Supabase env vars. Copy .env.example to .env.local and fill them in.')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
