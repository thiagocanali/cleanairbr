-- Disposable PostgreSQL 17 only. Runs in CI with PGPASSWORD=ci-only-not-production.
-- BEGIN/ROLLBACK guarantees that roles and synthetic data cannot survive this check.
BEGIN;
CREATE ROLE cleanair_runtime_ci NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO cleanair_runtime_ci;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO cleanair_runtime_ci;
DO $$
BEGIN
  IF has_function_privilege('cleanair_runtime_ci','public.create_service_visit(uuid,text,text,date,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Expected function to be unavailable before an explicit runtime grant';
  END IF;
END $$;
GRANT EXECUTE ON FUNCTION public.create_service_visit(uuid,text,text,date,jsonb) TO cleanair_runtime_ci;
SET ROLE cleanair_runtime_ci;
DO $$
BEGIN
  IF current_user <> 'cleanair_runtime_ci' OR
    (SELECT rolbypassrls FROM pg_roles WHERE rolname=current_user)
  THEN RAISE EXCEPTION 'Wrong role or an unexpected RLS bypass'; END IF;
END $$;
INSERT INTO public.customers(full_name, contact_consent)
 VALUES ('PRZERO-CI-RUNTIME-ROLE', false)
 RETURNING id AS synthetic_customer_id \gset
INSERT INTO public.equipment(customer_id, label)
 VALUES (:'synthetic_customer_id'::uuid,'PRZERO-CI-EQUIPMENT')
 RETURNING id AS synthetic_equipment_id \gset
SELECT public.create_service_visit(
 :'synthetic_equipment_id'::uuid, 'higienizacao','Synthetic role transaction',
 '2026-12-09'::date,
 '[{"phase":"antes","air_velocity_ms":2.50},{"phase":"depois","air_velocity_ms":3.20}]'::jsonb
) AS synthetic_visit_id \gset
DO $$
DECLARE measurement_count integer; reminder_count integer;
BEGIN
 SELECT count(*) INTO measurement_count
 FROM public.measurements m
 JOIN public.service_visits v ON v.id=m.visit_id
 WHERE v.description='Synthetic role transaction';
 SELECT count(*) INTO reminder_count
 FROM public.reminders r
 JOIN public.service_visits v ON v.id=r.visit_id
 WHERE v.description='Synthetic role transaction';
 IF measurement_count<>2 OR reminder_count<>1 THEN
   RAISE EXCEPTION 'Runtime role did not persist the atomic visit correctly';
 END IF;
END $$;
UPDATE public.reminders SET status='concluido',contacted_at=now()
 WHERE visit_id=:'synthetic_visit_id'::uuid AND status='pendente';
DO $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM public.reminders r
   JOIN public.service_visits v ON r.visit_id=v.id
   WHERE v.description='Synthetic role transaction'
     AND r.status='concluido' AND r.contacted_at IS NOT NULL
 ) THEN RAISE EXCEPTION 'Reminders were not completed by the runtime role'; END IF;
END $$;
DELETE FROM public.customers
 WHERE id=:'synthetic_customer_id'::uuid AND full_name='PRZERO-CI-RUNTIME-ROLE';
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.service_visits WHERE description='Synthetic role transaction')
 OR EXISTS (SELECT 1 FROM public.equipment WHERE label='PRZERO-CI-EQUIPMENT')
 OR EXISTS (SELECT 1 FROM public.customers WHERE full_name='PRZERO-CI-RUNTIME-ROLE')
 THEN RAISE EXCEPTION 'Synthetic cascade cleanup failed'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
-- On psql disconnect the synthetic database remains untouched by this test.
