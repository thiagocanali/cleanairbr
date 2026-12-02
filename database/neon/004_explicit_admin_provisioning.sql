-- Additive staging migration: never make an authenticated signup an admin by default.
-- Existing app_users records are unchanged; application admins must be explicitly provisioned.
ALTER TABLE public.app_users ALTER COLUMN role DROP DEFAULT;
