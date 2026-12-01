-- Only for PostgreSQL 17 container started by GitHub Actions; never a remote DB.
-- This script intentionally uses disposable synthetic identities and customer data.
CREATE ROLE cleanair_ci_untrusted NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
DO $$
BEGIN
  IF has_table_privilege('cleanair_ci_untrusted', 'public.customers', 'SELECT') OR
     has_table_privilege('cleanair_ci_untrusted', 'public.auth_session', 'SELECT') OR
     has_function_privilege('cleanair_ci_untrusted', 'public.create_service_visit(uuid,text,text,date,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'untrusted DB role has protected table/function access';
  END IF;
END $$;
DROP ROLE cleanair_ci_untrusted;

DO $$
DECLARE
  v_customer uuid;
  v_equipment uuid;
  v_visit uuid;
  v_admin_id uuid;
BEGIN
  INSERT INTO public.auth_user (id, name, email, email_verified)
  VALUES ('ci-auth-user', 'Conta Teste CI', 'auth-ci@example.invalid', true);
  INSERT INTO public.app_users (email,name,role,auth_user_id)
  VALUES ('admin-ci@example.invalid','Admin CI','admin','ci-auth-user')
  RETURNING id INTO v_admin_id;
  IF (SELECT count(*) FROM public.app_users WHERE id = v_admin_id AND auth_user_id = 'ci-auth-user' AND role='admin') <> 1 THEN
    RAISE EXCEPTION 'admin linkage missing';
  END IF;
  INSERT INTO public.auth_session (id, expires_at, token, user_id)
  VALUES ('ci-session', now() + interval '1 hour', 'ci-synthetic-session-do-not-use', 'ci-auth-user');
  INSERT INTO public.customers(full_name) VALUES('Cliente de teste CI') RETURNING id INTO v_customer;
  INSERT INTO public.equipment(customer_id,label)
  VALUES(v_customer,'Equipamento descartável CI') RETURNING id INTO v_equipment;

  v_visit := public.create_service_visit(
    v_equipment,'higienizacao','Visita sintética',DATE '2027-01-15',
    '[{"phase":"antes","air_velocity_ms":2.5,"outlet_temperature_c":27},{"phase":"depois","air_velocity_ms":4.5,"outlet_temperature_c":21}]'::jsonb
  );
  IF (SELECT count(*) FROM public.service_visits WHERE id=v_visit) <> 1 OR
     (SELECT count(*) FROM public.measurements WHERE visit_id=v_visit) <> 2 OR
     (SELECT count(*) FROM public.reminders WHERE visit_id=v_visit AND customer_id=v_customer AND equipment_id=v_equipment AND due_on=DATE '2027-01-15') <> 1 THEN
    RAISE EXCEPTION 'valid visit did not commit atomic children';
  END IF;
  -- The second measurement fails after the first was inserted. PL/pgSQL
  -- exception handlers establish a subtransaction: no partial visit survives.
  BEGIN
    PERFORM public.create_service_visit(
      v_equipment,'higienizacao','Duplicada',NULL,
      '[{"phase":"antes","air_velocity_ms":1},{"phase":"antes","air_velocity_ms":3}]'::jsonb
    );
    RAISE EXCEPTION 'duplicate measurement unexpectedly accepted';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
  IF (SELECT count(*) FROM public.service_visits WHERE equipment_id=v_equipment) <> 1 OR
     (SELECT count(*) FROM public.measurements) <> 2 OR
     (SELECT count(*) FROM public.reminders) <> 1 THEN
    RAISE EXCEPTION 'failed visit left partial database writes';
  END IF;
  BEGIN
    PERFORM public.create_service_visit('00000000-0000-4000-8000-000000000000'::uuid,'higienizacao',NULL,NULL,'[]'::jsonb);
    RAISE EXCEPTION 'unknown equipment unexpectedly accepted';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;
  DELETE FROM public.auth_user WHERE id='ci-auth-user';
  IF (SELECT count(*) FROM public.auth_session WHERE id='ci-session') <> 0 OR
     (SELECT count(*) FROM public.app_users WHERE id=v_admin_id AND auth_user_id IS NULL) <> 1 THEN
    RAISE EXCEPTION 'auth session cascade or admin link reset failed';
  END IF;
END $$;
