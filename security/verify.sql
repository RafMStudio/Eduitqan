-- Read-only deployment assertion. Run with a role that can inspect policy metadata.
DO $check$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_programs','annual_program_reports','course_reports','courses','operational_plans','plos','program_memberships','program_settings','profiles','audit_log','course_report_history','kpi_years','kpi_priorities','kpi_actions','kpi_definitions','project_keepalive'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies p JOIN pg_class c ON c.relname=p.tablename
      WHERE p.schemaname='public' AND c.relnamespace='public'::regnamespace
        AND p.tablename=t AND c.relrowsecurity AND p.policyname='eduitqan_deny_anon'
        AND p.permissive='RESTRICTIVE' AND p.roles='{anon}' AND p.cmd='ALL'
        AND p.qual='false' AND p.with_check='false'
        AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
    ) THEN RAISE EXCEPTION 'Academic access policy check failed for %', t;
    END IF;
  END LOOP;
END $check$;
