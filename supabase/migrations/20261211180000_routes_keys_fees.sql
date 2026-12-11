-- 11/12/2026 (Guillaume) ·
-- 1. The route of each application type per entity (portal, category) was still keyed by the old entity codes (AJD, ASJ, ASF, TEC)
--    since they were renamed on 29/10: S.A.M. showed "—" and never knew the portal. Keys renamed (ASJMT, ASJFR, ASFFR, ASTFR).
update authority_file_types set routes = (
  select coalesce(jsonb_object_agg(case k when 'AJD' then 'ASJMT' when 'ASJ' then 'ASJFR' when 'ASF' then 'ASFFR' when 'TEC' then 'ASTFR' else k end, v), '{}'::jsonb)
  from jsonb_each(routes) as e(k, v))
where routes ?| array['AJD','ASJ','ASF','TEC'];
-- 2. Fees are not the business of a project: the closing task of T7-AVG no longer records them.
update project_tasks set title = regexp_replace(title, ',\s*record fees', '', 'i'), updated_at = now()
  where project_id = '80f3ce01-0032-4de1-8105-1418c14acf74' and title ~* 'record fees';
-- 3. T7-AVG, the owner's choice of type: the TrustFlight tech log task and the closing task are "Other".
update project_tasks set kind = 'other', updated_at = now()
  where project_id = '80f3ce01-0032-4de1-8105-1418c14acf74' and (title ilike 'Set up TrustFlight tech log%' or title ilike 'Close project:%');
