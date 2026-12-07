-- 07/12 (Guillaume: « intègre les audits pour Astonjet ») · as for Astonfly: one programme per cycle, as on the server, and every
-- internal audit (Centrik history included) in the programme of its cycle. Authority audits are left where they are.
-- Astonjet Ltd (ASJMT), ENR-OPS-01 (SharePoint ASTONJET Ltd › REC / MOC):
--   Ed.01 (30/10/2023)            Year 2024, replaced by Ed.02 in April 2024        → 01/2024 – 04/2024
--   Ed.02 Rev.00-02 (04-12/2024)  2024-2025, May to April                           → 05/2024 – 04/2025
--   Ed.03 Rev.00-04 (04/2025-03/2026) 2025-2026, May to April; Ed.04 Rev.01 (06/04/2026) changed the layout to Jan-Dec and took
--                                  the Jan-Apr 2026 audits into the 2026 plan       → 05/2025 – 12/2025
--   Ed.04 Rev.02 (30/07/2026)     Year 2026 (programme in force)                   → 01/2026 – 12/2026
-- Astonjet SAS (ASJFR), ENR-OPS-01 Programme d'audit IR-OPS (SharePoint ASTONJET SAS › 7 - REC Records › OPS › _OLD / Audit plan):
--   2022-2023 Ed.13-15 → 01/2022 – 12/2023 · 2024-2025 Ed.01 Rev.00-03 → 01/2024 – 12/2025 · 2026-2027 Ed.01 Rev.04 (in force)
create or replace function pg_temp.cycle(e entity_code, t text, ref text, s date, f date, nominal int, always boolean) returns uuid language plpgsql as $$
declare cur uuid; pid uuid; n int;
begin
  select id into cur from audit_programmes where entity = e and starts_on <= '2026-12-07' and ends_on >= '2026-12-07' and status <> 'closed' order by starts_on desc limit 1;
  if cur is null then return null; end if;
  select id into pid from audit_programmes where entity = e and starts_on = s;
  if pid is null then
    select count(*) into n from audits where entity = e and kind <> 'authority' and planned_month between s and f and (programme_id is null or programme_id = cur);
    if n = 0 and not always then return null; end if;
    insert into audit_programmes (entity, title, reference, domains, cycle_months, starts_on, ends_on, requirements, status, note)
    select e, t, ref, domains, nominal, s, f, requirements, case when f < '2026-12-07' then 'closed' else 'draft' end,
           'Cycle repris du plan d''audit du serveur (' || ref || ') le 07/12/2026 ; audits Centrik rattachés par date.'
    from audit_programmes where id = cur returning id into pid;
    insert into audit_modules (programme_id, code, title, domain, kind, requirements, sort, active, checklist_id, subcontractor_id, check_ids)
    select pid, code, title, domain, kind, requirements, sort, active, checklist_id, subcontractor_id, check_ids
    from audit_modules where programme_id = cur and kind <> 'authority';
  end if;
  -- the internal audits of that period (not yet in a programme, or wrongly in the one in force)
  update audits a set programme_id = pid,
         module_id = coalesce(
           (select m2.id from audit_modules m2 where m2.programme_id = pid and a.checklist_id is not null and m2.checklist_id = a.checklist_id order by m2.sort limit 1),
           (select m2.id from audit_modules m1 join audit_modules m2 on m2.programme_id = pid and m2.code = m1.code where m1.id = a.module_id limit 1))
  where a.entity = e and a.kind <> 'authority' and a.planned_month between s and f and (a.programme_id is null or a.programme_id = cur);
  return pid;
end $$;

do $$
declare cur uuid; prev uuid;
begin
  -- Astonjet Ltd
  perform pg_temp.cycle('ASJMT', 'Audit plan AJD 2024 (ENR-OPS-01 Ed.01)', 'ENR-OPS-01 Ed.01', '2024-01-01', '2024-04-30', 12, false);
  perform pg_temp.cycle('ASJMT', 'Audit plan AJD 2024-2025 (ENR-OPS-01 Ed.02)', 'ENR-OPS-01 Ed.02 Rev.02', '2024-05-01', '2025-04-30', 12, false);
  prev := pg_temp.cycle('ASJMT', 'Audit plan AJD 2025-2026 (ENR-OPS-01 Ed.03)', 'ENR-OPS-01 Ed.03 Rev.04', '2025-05-01', '2025-12-31', 12, true);
  select id into cur from audit_programmes where entity = 'ASJMT' and starts_on <= '2026-12-07' and ends_on >= '2026-12-07' and status <> 'closed' order by starts_on desc limit 1;
  if cur is not null then
    update audit_programmes set previous_id = coalesce(previous_id, prev), reference = coalesce(nullif(reference, ''), 'ENR-OPS-01 Ed.04 Rev.02 · ENR-M-01') where id = cur;
    -- planned beyond the cycle in force → draft of the next one
    perform pg_temp.cycle('ASJMT', 'Audit plan AJD 2027 (draft)', 'ENR-OPS-01, next edition', (select ends_on + 1 from audit_programmes where id = cur), (select (ends_on + interval '12 months')::date from audit_programmes where id = cur), 12, false);
  end if;

  -- Astonjet SAS
  perform pg_temp.cycle('ASJFR', 'Programme d''audit IR-OPS 2022-2023 (ENR-OPS-01 Ed.15)', 'ENR-OPS-01 Ed.15', '2022-01-01', '2023-12-31', 24, false);
  prev := pg_temp.cycle('ASJFR', 'Programme d''audit IR-OPS 2024-2025 (ENR-OPS-01 Ed.01 Rev.03)', 'ENR-OPS-01 Ed.01 Rev.03', '2024-01-01', '2025-12-31', 24, true);
  select id into cur from audit_programmes where entity = 'ASJFR' and starts_on <= '2026-12-07' and ends_on >= '2026-12-07' and status <> 'closed' order by starts_on desc limit 1;
  if cur is not null then
    update audit_programmes set previous_id = coalesce(previous_id, prev) where id = cur;
    perform pg_temp.cycle('ASJFR', 'Programme d''audit IR-OPS 2028-2029 (draft)', 'ENR-OPS-01, next edition', (select ends_on + 1 from audit_programmes where id = cur), (select (ends_on + interval '24 months')::date from audit_programmes where id = cur), 24, false);
  end if;
end $$;
