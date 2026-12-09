-- MAN-07 (09/12/2026, Guillaume) · Manpower plans of Astonjet Ltd and Astonjet (France) revised after the analysis of the tasks:
-- the internal audits follow the audit programmes (36 a year at Astonjet Ltd, OPS and CAMO; 12 a year in France, OPS; 16 hours each),
-- the lines that said the same thing are merged (reports and events; reports to the SRB; "manage" and "monitor" the CMS; the safety
-- part of the MSM), what was missing is added (findings and audits of the authority, SAG, upkeep of the ERP, IS risk assessment, IS
-- events) and Part-IS is a department of its own. No FDM and no CAMO in France.
-- Astonjet Ltd: 3 870 h (Compliance & Safety) + 268 h (Part-IS), was 4 434 h. Astonjet (France): 2 171 h + 261 h, was 3 400 h.
do $$
declare e entity_code; who uuid; old jsonb; d text; ti numeric; si numeric; fi numeric;
begin
  select id into who from people where display_name ilike '%guillaume%' and display_name ilike '%fourni%' limit 1;
  foreach e in array array['ASJMT','ASJFR']::entity_code[] loop
    if exists (select 1 from manpower_tasks where entity = e and task = 'Prepare, conduct and report the internal audits') then continue; end if;
    select coalesce(jsonb_agg(to_jsonb(t) order by t.department, t.block_ord, t.theme_ord, t.ord), '[]'::jsonb) into old from manpower_tasks t where entity = e;
    delete from manpower_tasks where entity = e;
    insert into manpower_tasks (entity, department, block, block_ord, theme, theme_ord, ord, task, basis, hours, note, updated_by)
    select v.entity::entity_code, v.department, v.block, v.block_ord, v.theme, v.theme_ord, v.ord, v.task, v.basis, v.hours, v.note, who from (values
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 1, 'Keep the audit programme up to date', 'monthly', 4, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 2, 'Prepare, conduct and report the internal audits', 'yearly', 576, '36 audits a year (OPS and CAMO), 16 hours each'),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 3, 'Follow up the internal findings and the corrective and preventive actions', 'weekly', 4, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 4, 'Answer the findings of the authority and prepare its audits', 'monthly', 8, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Subcontractors', 2, 1, 'Liaise with the compliance departments of suppliers, subcontractors, and customers', 'weekly', 3, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Subcontractors', 2, 2, 'Perform compliance oversight of contracted organisations (incl. audits)', 'yearly', 80, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 1, 'Run the Compliance Monitoring System: indicators, management review, reports to the Accountable Manager', 'weekly', 5, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 2, 'Maintain and update the Management System Manual (compliance and safety parts)', 'monthly', 6, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 3, 'Publish and disseminate documentation relevant to the management system', 'weekly', 2, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 4, 'Follow the regulatory changes and adapt the internal systems', 'monthly', 8, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Competency & Training', 4, 1, 'Perform competency assessments of nominated persons and internal auditors', 'yearly', 20, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Competency & Training', 4, 2, 'Ensure compliance-related training and awareness for involved personnel', 'monthly', 6, null),
    ('ASJMT', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Authority', 5, 1, 'Liaise with TMCAD regarding CMS matters', 'weekly', 2, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Reports & Investigations', 6, 1, 'Process the reports (ASR, MOR…), follow up the events and lead the investigations', 'weekly', 10, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 1, 'Analyse, manage, and mitigate operational risks', 'monthly', 15, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 2, 'Maintain and review the hazard log', 'weekly', 2, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 3, 'Ensure the effectiveness of risk mitigation measures', 'monthly', 6, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 4, 'Provide advice and solutions on safety-related concerns', 'weekly', 3, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Performance', 8, 1, 'Develop and maintain Safety Performance Indicators (SPIs)', 'monthly', 3, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Performance', 8, 2, 'Report on SMS performance to the Safety Review Board', 'yearly', 30, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Performance', 8, 3, 'Prepare and hold the Safety Action Group', 'yearly', 24, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 9, 1, 'Promote a proactive and positive safety culture', 'weekly', 5, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 9, 2, 'Ensure staff receive SMS training that meets regulatory and operational needs', 'monthly', 6, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 9, 3, 'Organise safety promotion activities (e.g. safety briefings, newsletters)', 'monthly', 6, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Emergency Response', 10, 1, 'Keep the Emergency Response Plan up to date and run its drills', 'yearly', 32, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'FDM', 11, 1, 'Act as trustee of the FDM programme', 'weekly', 2, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'FDM', 11, 2, 'Organise and chair FDM/ASR meetings', 'monthly', 4, null),
    ('ASJMT', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'FDM', 11, 3, 'Monitor the follow-up of exceedances and support trend analysis', 'weekly', 3, null),
    ('ASJMT', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 1, 'Participate in the determination of new projects', 'monthly', 6, null),
    ('ASJMT', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 2, 'Create and follow the management of change', 'monthly', 4, null),
    ('ASJMT', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 3, 'Liaise with relevant personnel to create the TMCAD application', 'monthly', 10, null),
    ('ASJMT', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 4, 'Publish the relevant documents once the application or project is approved', 'monthly', 1, null),
    ('ASJMT', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 5, 'Communication regarding implementation', 'monthly', 2, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 1, 'Conduct cybersecurity audits and monitoring of IT, EFB, and safety-critical systems', 'monthly', 2, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 2, 'Ensure cybersecurity requirements are included in supplier oversight (EFB provider, maintenance software, IT contractors)', 'monthly', 2, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 3, 'Maintain and update cybersecurity procedures as part of the ISMS (policies, manuals, risk register)', 'weekly', 2, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 4, 'Provide cybersecurity awareness and training for staff (phishing, password hygiene, EFB risks)', 'yearly', 32, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 5, 'Liaise with TMCAD/EASA on Part-IS compliance, incident reporting, and audits', 'monthly', 3, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 6, 'Run the cybersecurity incident simulation or continuity drill', 'yearly', 8, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 7, 'Carry out and review the information security risk assessment', 'yearly', 24, null),
    ('ASJMT', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 8, 'Handle information security events and incidents', 'monthly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 1, 'Keep the audit programme up to date', 'monthly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 2, 'Prepare, conduct and report the internal audits', 'yearly', 192, '12 audits a year (24 over the 24-month cycle, OPS), 16 hours each'),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 3, 'Follow up the internal findings and the corrective and preventive actions', 'weekly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Audit Programme & Audits', 1, 4, 'Answer the findings of the authority and prepare its audits', 'monthly', 5, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Subcontractors', 2, 1, 'Liaise with the compliance departments of suppliers, subcontractors, and customers', 'weekly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Subcontractors', 2, 2, 'Perform compliance oversight of contracted organisations (incl. audits)', 'yearly', 40, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 1, 'Run the Compliance Monitoring System: indicators, management review, reports to the Accountable Manager', 'weekly', 3, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 2, 'Maintain and update the Management System Manual (compliance and safety parts)', 'monthly', 5, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 3, 'Publish and disseminate documentation relevant to the management system', 'weekly', 1, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Management System & Documentation', 3, 4, 'Follow the regulatory changes and adapt the internal systems', 'monthly', 8, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Competency & Training', 4, 1, 'Perform competency assessments of nominated persons and internal auditors', 'yearly', 10, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Competency & Training', 4, 2, 'Ensure compliance-related training and awareness for involved personnel', 'monthly', 6, null),
    ('ASJFR', 'Compliance & Safety', 'Compliance Monitoring Responsibilities', 1, 'Authority', 5, 1, 'Liaise with DSAC/OSAC regarding CMS matters', 'weekly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Reports & Investigations', 6, 1, 'Process the reports (ASR, MOR…), follow up the events and lead the investigations', 'weekly', 6, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 1, 'Analyse, manage, and mitigate operational risks', 'monthly', 10, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 2, 'Maintain and review the hazard log', 'weekly', 1, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 3, 'Ensure the effectiveness of risk mitigation measures', 'monthly', 4, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 7, 4, 'Provide advice and solutions on safety-related concerns', 'weekly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Performance', 8, 1, 'Develop and maintain Safety Performance Indicators (SPIs)', 'monthly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Performance', 8, 2, 'Report on SMS performance to the Safety Review Board', 'yearly', 25, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Performance', 8, 3, 'Prepare and hold the Safety Action Group', 'yearly', 24, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 9, 1, 'Promote a proactive and positive safety culture', 'weekly', 2, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 9, 2, 'Ensure staff receive SMS training that meets regulatory and operational needs', 'monthly', 6, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 9, 3, 'Organise safety promotion activities (e.g. safety briefings, newsletters)', 'monthly', 6, null),
    ('ASJFR', 'Compliance & Safety', 'Safety Management Responsibilities', 2, 'Emergency Response', 10, 1, 'Keep the Emergency Response Plan up to date and run its drills', 'yearly', 32, null),
    ('ASJFR', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 1, 'Participate in the determination of new projects', 'monthly', 4, null),
    ('ASJFR', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 2, 'Create and follow the management of change', 'monthly', 3, null),
    ('ASJFR', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 3, 'Liaise with relevant personnel to create the DSAC application', 'monthly', 6, null),
    ('ASJFR', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 4, 'Publish the relevant documents once the application or project is approved', 'monthly', 1, null),
    ('ASJFR', 'Compliance & Safety', 'Project Management', 3, 'Project process', 12, 5, 'Communication regarding implementation', 'monthly', 2, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 1, 'Conduct cybersecurity audits and monitoring of IT, EFB, and safety-critical systems', 'monthly', 2, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 2, 'Ensure cybersecurity requirements are included in supplier oversight (EFB provider, maintenance software, IT contractors)', 'monthly', 2, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 3, 'Maintain and update cybersecurity procedures as part of the ISMS (policies, manuals, risk register)', 'weekly', 2, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 4, 'Provide cybersecurity awareness and training for staff (phishing, password hygiene, EFB risks)', 'yearly', 25, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 5, 'Liaise with DSAC/OSAC/EASA on Part-IS compliance, incident reporting, and audits', 'monthly', 3, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 6, 'Run the cybersecurity incident simulation or continuity drill', 'yearly', 8, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 7, 'Carry out and review the information security risk assessment', 'yearly', 24, null),
    ('ASJFR', 'Part-IS', 'Information Security Responsibilities', 1, 'Part-IS', 1, 8, 'Handle information security events and incidents', 'monthly', 2, null)
    ) as v(entity, department, block, block_ord, theme, theme_ord, ord, task, basis, hours, note)
    where v.entity = e::text;
    foreach d in array array['Compliance & Safety','Part-IS'] loop
      select coalesce(sum(hours * case basis when 'weekly' then 48 when 'monthly' then 12 else 1 end), 0) into ti from manpower_tasks where entity = e and department = d;
      select coalesce(sum(weekly_hours * 44), 0), coalesce(sum(fte), 0) into si, fi from manpower_staff where entity = e and department = d;
      insert into manpower_reviews (entity, department, reason, reviewed_on, needed_hours, available_hours, fte, by_person, by_name)
        values (e, d, 'Tasks revised: audits counted from the audit programme, duplicated lines merged, missing tasks added', date '2026-12-09', ti, si, fi, who, 'Guillaume FOURNIE');
    end loop;
    insert into audit_log (actor, entity, object_type, object_id, action, before, after)
      values (who, e, 'manpower_plan', e::text, 'manpower_tasks_revised', old, (select jsonb_agg(to_jsonb(t) order by t.department, t.block_ord, t.theme_ord, t.ord) from manpower_tasks t where entity = e));
  end loop;
end $$;
