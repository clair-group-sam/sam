-- 07/12 · The Astonfly audits written « TTF » in Monday were performed by Loïc Rudelle, then at Time To Fly
-- (audit reports « CR Audit ATO / NCO / FSTD Astonfly », 02/2025: « Auditeur(s) : Loïc RUDELLE (Time to fly) »; his accreditation sheet
-- lists the ASTONFLY ATO / NCO / FSTD audits of 02/2025 and the FSTD audit of 13/11/2025). The company is not the auditor.
update audits set external_auditor = 'L. Rudelle (Time To Fly)'
where entity = 'ASFFR' and kind <> 'authority' and upper(trim(coalesce(external_auditor, ''))) = 'TTF';
