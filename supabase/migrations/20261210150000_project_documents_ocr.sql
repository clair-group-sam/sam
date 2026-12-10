-- PRJ-05 (10/12/2026, Guillaume) · Projects: a folder of documents for the whole project (not only task by task), and the text of
-- each document read by S.A.M. (scanned PDFs and photos included), kept with it so that the folder can be searched.
-- A document of the project is a line of project_task_files without a task.
alter table project_task_files alter column task_id drop not null;
alter table project_task_files add column if not exists text text;                 -- the text of the document, page by page
alter table project_task_files add column if not exists text_status text check (text_status in ('done', 'partial', 'failed'));
alter table project_task_files add column if not exists text_note text;            -- why it failed, or what was not read
alter table project_task_files add column if not exists text_at timestamptz;
alter table project_task_files add column if not exists mime text;
create index if not exists project_task_files_project on project_task_files (project_id, at);
