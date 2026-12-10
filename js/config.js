/*
 * YS27 — postavke
 * ----------------
 * Za prijavu korisnika i spremanje u oblak upiši podatke svog Supabase projekta
 * (Supabase → Project Settings → API). Ako ostaviš prazno, YS27 radi u
 * lokalnom načinu: dizajni se spremaju samo u pregledniku.
 *
 * "anon public" ključ smije biti javan (zaštitu radi Row Level Security iz supabase/schema.sql).
 * NIKAD ovdje ne stavljaj "service_role" ključ.
 */
window.YS27_CONFIG = {
  SUPABASE_URL: '',        // npr. 'https://abcdxyz.supabase.co'
  SUPABASE_ANON_KEY: '',   // npr. 'eyJhbGciOi...'
  STORAGE_BUCKET: 'uploads'
};
