-- Fecha a tabela payments à API pública da Supabase (PostgREST).
-- O servidor usa o papel dono da tabela e não é afetado.
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payments FROM anon, authenticated;
