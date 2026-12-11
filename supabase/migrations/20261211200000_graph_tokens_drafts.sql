-- 11/12/2026 (Guillaume) · S.A.M. prepares e-mails to the authorities that have no portal (SMAR) as DRAFTS in the mailbox of the
-- person: it needs that person's Microsoft rights (Mail.ReadWrite, delegated). The refresh token is kept encrypted by the app, server
-- side only, and only for the super admin: the others prepare by hand. S.A.M. creates drafts, never sends.
create table if not exists graph_tokens (
  person_id uuid primary key references people(id) on delete cascade,
  refresh_enc text not null,
  updated_at timestamptz not null default now()
);
alter table graph_tokens enable row level security; -- no policy: only the server (service role) reads or writes it
