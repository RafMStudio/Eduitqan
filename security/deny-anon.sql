-- Only the unauthenticated Postgres role is targeted. Keep existing membership policies.
SET LOCAL lock_timeout = '2s';
CREATE POLICY eduitqan_deny_anon ON public.academic_programs AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.annual_program_reports AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.course_reports AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.courses AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.operational_plans AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.plos AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.program_memberships AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.program_settings AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.profiles AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.audit_log AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.course_report_history AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.kpi_years AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.kpi_priorities AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.kpi_actions AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.kpi_definitions AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY eduitqan_deny_anon ON public.project_keepalive AS RESTRICTIVE FOR ALL TO anon USING (false) WITH CHECK (false);
