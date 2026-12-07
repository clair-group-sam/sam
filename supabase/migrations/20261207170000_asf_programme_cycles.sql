-- 07/12 (Guillaume: « on mélange les cycles ») · Astonfly: one programme per 24-month cycle, as on the server
-- (Management System › ASTONFLY › ATO › 01 - Programme de surveillance):
--   2023-2025  ENR-ATO-01 Ed.8, cycle 09/02/2023 – 02/2025 (closed; ATO audits of 11-19/02/2025 close it)
--   2025-2027  ENR-ATO-01 Ed.2 Rev.5 (25/11/2026), cycle 03/2025 – 02/2027 (in force)
--   2027-2029  « prévisionnel » of Ed.2 Rev.5, to be confirmed in Ed.3 (02/2027) → draft
-- Audits planned outside the cycle in force move to the programme of their cycle, with the module of the same code.
-- Compliance checks: Ed.2 Rev.5 keeps only CC-07 (quarterly, Web Manuals / METEOR); CC-01…CC-16 came from the
-- Ed.2 Rev.0 draft (09/2026, tab « Contrôles de conformité », dropped in the published editions) → set inactive, not deleted.
do $$
declare cur uuid; prev uuid; nxt uuid;
begin
  select id into cur from audit_programmes where entity = 'ASFFR' and starts_on <= '2026-12-07' and ends_on >= '2026-12-07' order by starts_on desc limit 1;
  if cur is null then return; end if;
  update audit_programmes set reference = 'ENR-ATO-01 Ed.2 Rev.5 (25/11/2026), MSM §2.2.3' where id = cur;

  -- previous cycle 2023-2025
  select id into prev from audit_programmes where entity = 'ASFFR' and ends_on < (select starts_on from audit_programmes where id = cur) order by starts_on desc limit 1;
  if prev is null then
    insert into audit_programmes (entity, title, reference, domains, cycle_months, starts_on, ends_on, requirements, status, note)
    select 'ASFFR', 'Programme d''audit ASTONFLY 2023-2025', 'ENR-ATO-01 Ed.8 (2023-2025)', domains, 24, '2023-02-09', '2025-02-28',
           array['ORA.GEN.105','ORA.GEN.115 (a)','ORA.GEN.115 (b)','ORA.GEN.120','ORA.GEN.125','ORA.GEN.130','ORA.GEN.135','ORA.GEN.140','ORA.GEN.150 à 220 (sauf 210 et 215)','ORA.GEN.210','ORA.GEN.215','ORA.ATO.110 à 230','ORA.FSTD.100','GM2 ORA.FSTD.100','ORA.FSTD.105','ORA.FSTD.110','ORA.FSTD.115','ORA.FSTD.120','ORA.FSTD.200 à 235','ORA.FSTD.240','CS-FSTD(A)','NCO.GEN.100 à 155','NCO.OP.100 à 220','NCO.POL.100 à 110'],
           'closed', 'Cycle de surveillance 09/02/2023 – 09/02/2025 (ENR-ATO-01 Programme d''audit ASTONFLY (2023-2025).xlsx, _Archives). ATO-ORG 11-12/02/2025, ATO-SG 19/02/2025, FSTD-ORG 21/12/2023, FSTD-ENT 26/10/2023.'
    from audit_programmes where id = cur returning id into prev;
    insert into audit_modules (programme_id, code, title, domain, kind, requirements, sort, active)
    select prev, code, title, domain, kind, requirements, sort, true from audit_modules
    where programme_id = cur and code in ('ATO-ORG','ATO-SG','ATO-NCO','FSTD-ORG','FSTD-ENT');
  end if;
  update audit_programmes set previous_id = prev where id = cur and previous_id is null;

  -- next cycle 2027-2029 (forecast)
  select id into nxt from audit_programmes where entity = 'ASFFR' and starts_on > (select ends_on from audit_programmes where id = cur) order by starts_on limit 1;
  if nxt is null then
    insert into audit_programmes (entity, title, reference, domains, cycle_months, starts_on, ends_on, requirements, status, previous_id, note)
    select 'ASFFR', 'Programme d''audit ASTONFLY 2027-2029 (prévisionnel)', 'ENR-ATO-01 Ed.2 Rev.5, prévisionnel', domains, 24, '2027-03-01', '2029-02-28', requirements, 'draft', cur,
           'Prévisionnel de l''onglet « Planning 24 mois » d''ENR-ATO-01 Ed.2 Rev.5, à confirmer lors de l''édition 3 (février 2027).'
    from audit_programmes where id = cur returning id into nxt;
    insert into audit_modules (programme_id, code, title, domain, kind, requirements, sort, active, subcontractor_id, check_ids)
    select nxt, code, title, domain, kind, requirements, sort, active, subcontractor_id, check_ids from audit_modules where programme_id = cur;
  end if;

  -- move the audits to the programme of their cycle
  update audits a set programme_id = prev,
         module_id = (select m2.id from audit_modules m1 join audit_modules m2 on m2.programme_id = prev and m2.code = m1.code where m1.id = a.module_id)
  where a.entity = 'ASFFR' and a.programme_id = cur and a.planned_month < '2025-03-01';
  update audits a set programme_id = nxt,
         module_id = (select m2.id from audit_modules m1 join audit_modules m2 on m2.programme_id = nxt and m2.code = m1.code where m1.id = a.module_id)
  where a.entity = 'ASFFR' and a.programme_id = cur and a.planned_month >= '2027-03-01';

  -- the 2023 FSTD audits of the previous cycle (not in S.A.M. yet)
  insert into audits (entity, number, programme_id, module_id, kind, domain, title, planned_month, planned_on, status, done_on, note)
  select 'ASFFR', v.num, prev, (select id from audit_modules where programme_id = prev and code = v.code), 'internal', 'FSTD', v.title, v.pm::date, v.d::date, 'closed', v.d::date,
         'ENR-ATO-01 2023-2025 (date de réalisation), archives SharePoint'
  from (values ('FSTD2023-10','FSTD-ENT','FSTD-ENT — Qualification et entretien (FSTD)','2023-10-01','2023-10-26'),
               ('FSTD2023-12','FSTD-ORG','FSTD-ORG — Organisation et supervision (FSTD)','2023-12-01','2023-12-21')) v(num, code, title, pm, d)
  where not exists (select 1 from audits x where x.entity = 'ASFFR' and x.number = v.num);
end $$;

-- subcontractor reviews linked to their subcontractor (same code as the module)
update audits a set subcontractor_id = s.id
from audit_modules m, subcontractors s
where a.module_id = m.id and m.kind = 'subcontractor' and s.entity = a.entity and s.code = m.code and a.subcontractor_id is null;

-- compliance checks of the plan in force: CC-07 only
update compliance_checks set active = false where entity = 'ASFFR' and code like 'CC-%' and code <> 'CC-07' and active;
insert into compliance_checks (entity, code, title, reference, domain, every_months, owner_role)
select 'ASFFR', 'CC-07', 'Web Manuals / METEOR consistency (manuals published vs approved or notified)', 'ORA.GEN.115 · ORA.ATO.130', 'ATO', 3, 'CMM'
where not exists (select 1 from compliance_checks where entity = 'ASFFR' and code = 'CC-07');
update compliance_checks set active = true, every_months = 3 where entity = 'ASFFR' and code = 'CC-07';
