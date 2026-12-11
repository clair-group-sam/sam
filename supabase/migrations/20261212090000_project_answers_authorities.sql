-- 12/12/2026 (Guillaume) ·
-- 1. An "Ask" task is closed with the answer received; S.A.M. then proposes what it changes in the project (validated by the owner).
alter table project_tasks add column if not exists answer text;
alter table project_tasks add column if not exists answered_at timestamptz;
-- 2. An application sent outside S.A.M. (e-mail, portal by the owner's Claude) is recorded as sent on its task.
alter table project_tasks add column if not exists sent_at date;
-- 3. The authorities and how they receive an application: S.A.M. prepares, the super admin's Claude files (portal) or drafts the
--    e-mail (never sent by S.A.M.). One line per authority; addresses per form when they differ.
create table if not exists authorities (
  code text primary key,                      -- TM-CAD, SMAR, DSAC, OSAC
  name text not null,
  channel text not null default 'portal' check (channel in ('portal', 'email', 'post')),
  portal_name text, portal_url text,
  email_to text,                              -- default address
  email_cc text[] not null default '{}',      -- always in copy (the case officer)
  contact_name text,
  form_emails jsonb not null default '{}',    -- {"SM 15":"licensing@smar.aero"}
  skills jsonb not null default '{}',         -- the skill the owner's Claude uses, by application type or form ({"*":"…"})
  notes text,
  updated_at timestamptz not null default now()
);
alter table authorities enable row level security;
drop policy if exists authorities_read on authorities; create policy authorities_read on authorities for select to authenticated using (true);
insert into authorities (code, name, channel, portal_name, portal_url, email_to, email_cc, contact_name, form_emails, skills, notes) values
 ('TM-CAD', 'Transport Malta, Civil Aviation Directorate', 'portal', 'Centrik TM-CAD', 'https://tmcad.centrik.net', null, '{}', null, '{}',
  '{"OM-APP":"tmcad-omd-submission","OM-NOT":"tmcad-omd-submission","AMP":"tmcad-amp-submission","CAME":"tmcad-came-submission","CAMO-VAR":"tmcad-part-camo-extension","*":"tmcad-omd-submission"}', 'Applications filed on Centrik; never Submit for the owner.'),
 ('SMAR', 'San Marino Civil Aviation Authority', 'email', null, null, 'registration@smar.aero', array['operations@smar.aero'], 'Marco Stefanelli',
  '{"SM 15":"licensing@smar.aero","SM 16":"licensing@smar.aero"}', '{}', 'Everything by e-mail. Subject: "<registration> – Form SM xx – <object>".'),
 ('DSAC', 'Direction de la sécurité de l''Aviation civile', 'portal', 'METEOR', 'https://meteor-app.dsac.aviation-civile.gouv.fr', null, '{}', null, '{}', '{"*":"meteor-depot-dossier"}', 'Dossiers on METEOR; never « Envoyer à la DSAC » for the owner.'),
 ('OSAC', 'Organisme pour la sécurité de l''aviation civile', 'portal', 'OSAC', null, null, '{}', null, '{}', '{}', null)
on conflict (code) do nothing;
