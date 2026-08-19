// Supabase Configuration
// Replace these placeholders with your actual Supabase project credentials.
// NEVER use the service_role key in frontend code — use only the anon/publishable key.

const SUPABASE_URL = 'https://idkipvvbnzjbpplilrhe.supabase.co/';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imlka2lwdnZibnpqYnBwbGlscmhlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY1ODc4ODIsImV4cCI6MjEwMjE2Mzg4Mn0.UvTBcLmx-tZ1-NR5Uf9U64eBIsDgiMeRH84AHIkz3sE';

/*
-- =============================================================
-- RLS SQL — Run these once in Supabase SQL Editor
-- =============================================================
-- ALTER TABLE orders       ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE users        ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE products     ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE destinations ENABLE ROW LEVEL SECURITY;
--
-- CREATE POLICY "auth read orders"       ON orders       FOR SELECT TO authenticated USING (true);
-- CREATE POLICY "auth read users"        ON users        FOR SELECT TO authenticated USING (true);
-- CREATE POLICY "auth read products"     ON products     FOR SELECT TO authenticated USING (true);
-- CREATE POLICY "auth read destinations" ON destinations FOR SELECT TO authenticated USING (true);
--
-- If login is removed and you use the anon key directly, also run:
-- CREATE POLICY "anon read orders"       ON orders       FOR SELECT TO anon USING (true);
-- CREATE POLICY "anon read users"        ON users        FOR SELECT TO anon USING (true);
-- CREATE POLICY "anon read products"     ON products     FOR SELECT TO anon USING (true);
-- CREATE POLICY "anon read destinations" ON destinations FOR SELECT TO anon USING (true);
*/
