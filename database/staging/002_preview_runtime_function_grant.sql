-- Only for disposable CleanAirBR Neon staging, never production migrations.
-- Run as the staging database owner after migrations 001-004 and role creation.
-- This principal is non-superuser with NOBYPASSRLS, branch pr-zero-C13 only.
-- Provisioned role: przero_c13_runtime. Replace only after explicit review.
GRANT EXECUTE ON FUNCTION public.create_service_visit(uuid,text,text,date,jsonb)
  TO przero_c13_runtime;
-- Do not grant function EXECUTE to PUBLIC, anon or authenticated.
-- Rollback (only if no staging requests are using the function):
-- REVOKE EXECUTE ON FUNCTION public.create_service_visit(uuid,text,text,date,jsonb)
--   FROM przero_c13_runtime;
