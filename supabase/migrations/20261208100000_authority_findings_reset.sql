-- 08/12 (Guillaume: « efface l'intégralité des écarts / observations avant l'import, page blanche ») · every finding of the authority
-- (Civil aviation findings and observations, all entities) is deleted, with what hangs on it in S.A.M.: rounds of analysis and expected
-- manual changes (cascade), the corrective actions opened for them, their tasks. Internal findings are kept. Chosen without a copy.
-- Then « ↓ Import from METEOR / TMCAD » brings them back from the portals.
create temp table _gone on commit drop as select id from findings where source = 'authority';
delete from tasks where ref_id in (select id from _gone);
delete from tasks where kind = 'action' and ref_id in (select id from safety_actions where finding_id in (select id from _gone));
delete from safety_actions where finding_id in (select id from _gone);
delete from findings where id in (select id from _gone);
