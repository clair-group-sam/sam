-- 16/12/2026 (Guillaume, 9HMAF) · the authority of a form of a project, when it is chosen by hand (« + Add a form », « Edit the form »).
-- Empty = read from the form number, then from the text, then from the CAA file, then the entity's own (lib/app-plate.ts › authorityOf).
alter table project_tasks add column if not exists authority text;
comment on column project_tasks.authority is 'Authority of a form (link_kind = authority_file) chosen by hand; null = read from the form';
