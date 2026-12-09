-- MAN-01 (09/12/2026, Guillaume) · Manpower plan: S.A.M. replaces the form ENR-CM-12. A department lists what it has to do, with the
-- hours each task takes (per week, per month or per year), and the people it has (position, share of a full time, hours a week).
-- S.A.M. totals the hours needed and the hours available and gives the share of the department used. Every review of the plan is
-- kept with its reason and the figures of that day (the "Track changes" of the form).
create table if not exists manpower_tasks (
  id uuid primary key default gen_random_uuid(),
  entity entity_code not null,
  department text not null default 'Compliance & Safety',
  block text not null,                       -- "Compliance Monitoring Responsibilities", "Safety Management Responsibilities"…
  block_ord int not null default 0,
  theme text not null,                       -- "Compliance Programme & Auditing"…
  theme_ord int not null default 0,
  ord int not null default 0,
  task text not null,
  basis text not null default 'weekly' check (basis in ('weekly','monthly','yearly')),
  hours numeric not null default 0,          -- hours per week, per month or per year, as the basis says (a week = 1/48 of the year, a month = 1/12, as on the form)
  note text,
  updated_at timestamptz not null default now(), updated_by uuid references people(id) on delete set null
);
create index if not exists manpower_tasks_entity on manpower_tasks (entity, department, block_ord, theme_ord, ord);
create table if not exists manpower_staff (
  id uuid primary key default gen_random_uuid(),
  entity entity_code not null,
  department text not null default 'Compliance & Safety',
  ord int not null default 0,
  title text not null,
  fte numeric not null default 1,            -- share of a full time counted for this department
  weekly_hours numeric not null default 40,  -- hours a week available (yearly = weekly x 44 working weeks, as on the form)
  note text,
  updated_at timestamptz not null default now(), updated_by uuid references people(id) on delete set null
);
create index if not exists manpower_staff_entity on manpower_staff (entity, department, ord);
create table if not exists manpower_reviews (
  id uuid primary key default gen_random_uuid(),
  entity entity_code not null,
  department text not null default 'Compliance & Safety',
  label text,                                -- edition / revision when one is kept ("1/1")
  reason text not null,
  reviewed_on date not null default current_date,
  needed_hours numeric, available_hours numeric, fte numeric,
  by_person uuid references people(id) on delete set null, by_name text,
  created_at timestamptz not null default now()
);
alter table manpower_tasks enable row level security; alter table manpower_staff enable row level security; alter table manpower_reviews enable row level security;
drop policy if exists manpower_tasks_read on manpower_tasks; create policy manpower_tasks_read on manpower_tasks for select to authenticated using (true);
drop policy if exists manpower_staff_read on manpower_staff; create policy manpower_staff_read on manpower_staff for select to authenticated using (true);
drop policy if exists manpower_reviews_read on manpower_reviews; create policy manpower_reviews_read on manpower_reviews for select to authenticated using (true);

-- Astonjet Ltd: the plan as on ENR-CM-12 Ed 1 Rev 1 (22/09/2025), read on SharePoint on 09/12/2026 (4 434 hours needed, 5 456 available, 81 %)
insert into manpower_tasks (entity, block, block_ord, theme, theme_ord, ord, task, basis, hours)
select entity::entity_code, block, block_ord, theme, theme_ord, ord, task, basis, hours from (values
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 1, 'Manage the Compliance Monitoring System (CMS) of the organisation', 'weekly', 10),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 2, 'Develop and maintain the Audit Programme; ensure it is implemented and continuously improved', 'weekly', 2),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 3, 'Plan and conduct internal audits, inspections, and surveys across OPS & CAMO', 'yearly', 260),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 4, 'Conduct cybersecurity audits and monitoring of IT, EFB, and safety-critical systems', 'monthly', 2),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 5, 'Liaise with the compliance departments of suppliers, subcontractors, and customers', 'weekly', 4),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 6, 'Perform compliance oversight of contracted organisations (incl. audits)', 'yearly', 80),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 7, 'Ensure cybersecurity requirements are included in supplier oversight (EFB provider, maintenance software, IT contractors)', 'monthly', 2),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 8, 'Monitor the functioning and effectiveness of the CMS', 'weekly', 3),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Compliance Programme & Auditing', 1, 9, 'Monitor the handling of non-conformities and implementation of corrective/preventive actions', 'weekly', 6),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Documentation & Management System', 2, 1, 'Maintain and update the Management System Manual (MSM).', 'monthly', 6),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Documentation & Management System', 2, 2, 'Publish and disseminate documentation relevant to the management system.', 'weekly', 2),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Documentation & Management System', 2, 3, 'Maintain and update cybersecurity procedures as part of the ISMS (policies, manuals, risk register)', 'weekly', 2),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Competency & Personnel Oversight', 3, 1, 'Perform competency assessments of nominated persons and internal auditors', 'yearly', 20),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Competency & Personnel Oversight', 3, 2, 'Ensure compliance-related training and awareness for involved personnel.', 'monthly', 6),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Competency & Personnel Oversight', 3, 3, 'Provide cybersecurity awareness and training for staff (phishing, password hygiene, EFB risks)', 'yearly', 32),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Regulatory Interface & External Liaison', 4, 1, 'Liaise with TMCAD regarding CMS matters', 'weekly', 2),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Regulatory Interface & External Liaison', 4, 2, 'Liaise with TMCAD/EASA on Part-IS compliance, incident reporting, and audits', 'monthly', 3),
  ('ASJMT', 'Compliance Monitoring Responsibilities', 1, 'Regulatory Interface & External Liaison', 4, 3, 'Maintain oversight of regulatory changes and ensure adaptation within internal systems', 'monthly', 4),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 1, 'Manage reporting system and analyse reported event', 'monthly', 15),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 2, 'Analyse, manage, and mitigate operational risks', 'monthly', 15),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 3, 'Maintain and review the hazard log/risk register', 'weekly', 2),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 4, 'Ensure the effectiveness of risk mitigation measures', 'monthly', 6),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Hazard & Risk Management', 5, 5, 'Provide advice and solutions on safety-related concerns', 'weekly', 3),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Safety Performance Monitoring', 6, 1, 'Develop and maintain Safety Performance Indicators (SPIs)', 'monthly', 3),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Safety Performance Monitoring', 6, 2, 'Monitor and report on SMS performance to the Safety Review Board', 'yearly', 20),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Safety Performance Monitoring', 6, 3, 'Ensure follow-up of internal events and investigation of occurrences and accidents', 'weekly', 4),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 1, 'Promote a proactive and positive safety culture.', 'weekly', 5),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 2, 'Ensure staff receive SMS training that meets regulatory and operational needs.', 'monthly', 6),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 3, 'Organise safety promotion activities (e.g. safety briefings, newsletters).', 'monthly', 6),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'Safety Promotion & Training', 7, 4, 'Conduct ERP and cybersecurity incident simulations or continuity drills', 'yearly', 16),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'SMS Documentation & Reporting', 8, 1, 'Maintain and update the Safety Management Manual and associated documentation.', 'weekly', 2),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'SMS Documentation & Reporting', 8, 2, 'Provide periodic SMS performance reports to the Safety Review Board.', 'yearly', 10),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'SMS Documentation & Reporting', 8, 3, 'Collect and analyse data from voluntary/involuntary reports (ASR, MORs, etc.) including Part IS', 'weekly', 6),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'FDM', 9, 1, 'Act as trustee of the FDM programme', 'weekly', 2),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'FDM', 9, 2, 'Organise and chair FDM/ASR meetings', 'monthly', 4),
  ('ASJMT', 'Safety Management Responsibilities', 2, 'FDM', 9, 3, 'Monitor the follow-up of exceedances and support trend analysis', 'weekly', 3),
  ('ASJMT', 'Project Management', 3, 'Project process', 10, 1, 'Participate in AOC''s new project determination', 'monthly', 6),
  ('ASJMT', 'Project Management', 3, 'Project process', 10, 2, 'Create and follow MOC', 'monthly', 4),
  ('ASJMT', 'Project Management', 3, 'Project process', 10, 3, 'Liaise with relevant personnel to create TMCAD application', 'monthly', 10),
  ('ASJMT', 'Project Management', 3, 'Project process', 10, 4, 'Publish relevant doc once application /project approved', 'monthly', 1),
  ('ASJMT', 'Project Management', 3, 'Project process', 10, 5, 'Communication regarding implementation', 'monthly', 2)
) as v(entity, block, block_ord, theme, theme_ord, ord, task, basis, hours)
where not exists (select 1 from manpower_tasks where entity = 'ASJMT');
insert into manpower_staff (entity, ord, title, fte, weekly_hours, note)
select entity::entity_code, ord, title, fte, weekly_hours, note from (values
  ('ASJMT', 1, 'CMM & SM & ISM', 0.6, 24, null),
  ('ASJMT', 2, 'Auditor & Deputy', 1, 40, null),
  ('ASJMT', 3, 'Safety Officer', 1, 40, null),
  ('ASJMT', 4, 'IT Manager', 0.5, 20, 'Employed full time, counted 50 % on Part-IS related topics')
) as v(entity, ord, title, fte, weekly_hours, note)
where not exists (select 1 from manpower_staff where entity = 'ASJMT');
insert into manpower_reviews (entity, label, reason, reviewed_on, by_name)
select entity::entity_code, label, reason, reviewed_on, by_name from (values
  ('ASJMT', '1/0', 'Creation', date '2025-05-20', 'ENR-CM-12'),
  ('ASJMT', '1/1', 'Part IS integration', date '2025-09-22', 'ENR-CM-12')
) as v(entity, label, reason, reviewed_on, by_name)
where not exists (select 1 from manpower_reviews where entity = 'ASJMT');
