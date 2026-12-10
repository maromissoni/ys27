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
  SUPABASE_URL: 'https://vwcfmmcnakdzofveedje.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_Bc0pJuKkgJrtpSS0tk6uRw_uFfiIjlm',   // javni (publishable) ključ
  STORAGE_BUCKET: 'uploads',
  // Korisnička imena: svaki račun dobije skrivenu internu adresu na ovoj domeni (na nju se ne šalju e-mailovi)
  USERNAME_DOMAIN: 'korisnici.maromissoni.github.io'
};
