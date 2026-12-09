-- MAN-02 (09/12/2026, Guillaume) · Manpower plan of Astonjet (France), as on ENR-CM-12 Ed 1 Rev 0 (21/10/2025), read on SharePoint
-- (ASTONJET SAS (FR AOC) / 7 - REC Records) on 09/12/2026: 38 tasks, 3 400 hours needed.
-- The form gives 1 408 hours a year to the CMM & SM for 0.4 of a full time and 16 hours a week (16 x 44 = 704): the hours a week are
-- kept as written, so S.A.M. counts 3 344 hours available where the form totals 4 048. To be settled by the CMM.
insert into manpower_tasks (entity, block, block_ord, theme, theme_ord, ord, task, basis, hours)
select entity::entity_code, block, block_ord, theme, theme_ord, ord, task, basis, hours from (values
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 1, 'Manage the Compliance Monitoring System (CMS) of the organisation', 'weekly', 10),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 2, 'Develop and maintain the Audit Programme; ensure it is implemented and continuously improved', 'weekly', 2),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 3, 'Plan and conduct internal audits, inspections, and surveys across OPS & CAMO', 'yearly', 260),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 4, 'Conduct cybersecurity audits and monitoring of IT, EFB, and safety-critical systems', 'monthly', 2),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 5, 'Liaise with the compliance departments of suppliers, subcontractors, and customers', 'weekly', 4),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 6, 'Perform compliance oversight of contracted organisations (incl. audits)', 'yearly', 40),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 7, 'Ensure cybersecurity requirements are included in supplier oversight (EFB provider, maintenance software, IT contractors)', 'monthly', 2),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 8, 'Monitor the functioning and effectiveness of the CMS', 'weekly', 3),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 9, 'Monitor the handling of non-conformities and implementation of corrective/preventive actions', 'weekly', 6),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Documentation & Management System', 2, 1, 'Maintain and update the Management System Manual (MSM).', 'monthly', 5),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Documentation & Management System', 2, 2, 'Publish and disseminate documentation relevant to the management system.', 'weekly', 1),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Documentation & Management System', 2, 3, 'Maintain and update cybersecurity procedures as part of the ISMS (policies, manuals, risk register)', 'weekly', 2),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Competency & Personnel Oversight', 3, 1, 'Perform competency assessments of nominated persons and internal auditors', 'yearly', 10),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Competency & Personnel Oversight', 3, 2, 'Ensure compliance-related training and awareness for involved personnel.', 'monthly', 6),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Competency & Personnel Oversight', 3, 3, 'Provide cybersecurity awareness and training for staff (phishing, password hygiene, EFB risks)', 'yearly', 25),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Regulatory Interface & External Liaison', 4, 1, 'Liaise with DSAC/OSAC regarding CMS matters', 'weekly', 2),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Regulatory Interface & External Liaison', 4, 2, 'Liaise with DSAC/OSAC/EASA on Part-IS compliance, incident reporting, and audits', 'monthly', 3),
  ('ASJFR', 'Compliance Monitoring Responsibilities', 1, 'Regulatory Interface & External Liaison', 4, 3, 'Maintain oversight of regulatory changes and ensure adaptation within internal systems', 'monthly', 4),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 1, 'Manage reporting system and analyse reported event', 'monthly', 10),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 2, 'Analyse, manage, and mitigate operational risks', 'monthly', 10),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 3, 'Maintain and review the hazard log/risk register', 'weekly', 1),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 4, 'Ensure the effectiveness of risk mitigation measures', 'monthly', 4),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 5, 'Provide advice and solutions on safety-related concerns', 'weekly', 2),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Safety Performance Monitoring', 6, 1, 'Develop and maintain Safety Performance Indicators (SPIs)', 'monthly', 2),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Safety Performance Monitoring', 6, 2, 'Monitor and report on SMS performance to the Safety Review Board', 'yearly', 15),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Safety Performance Monitoring', 6, 3, 'Ensure follow-up of internal events and investigation of occurrences and accidents', 'weekly', 2),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 1, 'Promote a proactive and positive safety culture.', 'weekly', 2),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 2, 'Ensure staff receive SMS training that meets regulatory and operational needs.', 'monthly', 6),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 3, 'Organise safety promotion activities (e.g. safety briefings, newsletters).', 'monthly', 6),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 4, 'Conduct ERP and cybersecurity incident simulations or continuity drills', 'yearly', 16),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'SMS Documentation & Reporting', 8, 1, 'Maintain and update the Safety Management Manual and associated documentation.', 'weekly', 1),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'SMS Documentation & Reporting', 8, 2, 'Provide periodic SMS performance reports to the Safety Review Board.', 'yearly', 10),
  ('ASJFR', 'Safety Management Responsibilities', 2, 'SMS Documentation & Reporting', 8, 3, 'Collect and analyse data from voluntary/involuntary reports (ASR, MORs, etc.) including Part IS', 'weekly', 6),
  ('ASJFR', 'Project Management', 3, 'Project process', 10, 1, 'Participate in AOC''s new project determination', 'monthly', 4),
  ('ASJFR', 'Project Management', 3, 'Project process', 10, 2, 'Create and follow MOC', 'monthly', 3),
  ('ASJFR', 'Project Management', 3, 'Project process', 10, 3, 'Liaise with relevant personnel to create DSAC/OSAC application', 'monthly', 6),
  ('ASJFR', 'Project Management', 3, 'Project process', 10, 4, 'Publish relevant doc once application /project approved', 'monthly', 1),
  ('ASJFR', 'Project Management', 3, 'Project process', 10, 5, 'Communication regarding implementation', 'monthly', 2)
) as v(entity, block, block_ord, theme, theme_ord, ord, task, basis, hours)
where not exists (select 1 from manpower_tasks where entity = 'ASJFR');
insert into manpower_staff (entity, ord, title, fte, weekly_hours, note)
select entity::entity_code, ord, title, fte, weekly_hours, note from (values
  ('ASJFR', 1, 'CMM & SM', 0.4, 16, 'ENR-CM-12 writes 1 408 hours a year for this line (16 hours a week x 44 weeks = 704): to check'),
  ('ASJFR', 2, 'Auditor & Deputy', 0.5, 20, null),
  ('ASJFR', 3, 'Safety Officer', 0.5, 20, null),
  ('ASJFR', 4, 'ISM', 0.5, 20, 'IT manager employed full time, counted 50 % on Part-IS related topics')
) as v(entity, ord, title, fte, weekly_hours, note)
where not exists (select 1 from manpower_staff where entity = 'ASJFR');
insert into manpower_reviews (entity, label, reason, reviewed_on, by_name)
select entity::entity_code, label, reason, reviewed_on, by_name from (values
  ('ASJFR', '1/0', 'Creation', date '2025-10-21', 'ENR-CM-12')
) as v(entity, label, reason, reviewed_on, by_name)
where not exists (select 1 from manpower_reviews where entity = 'ASJFR');
