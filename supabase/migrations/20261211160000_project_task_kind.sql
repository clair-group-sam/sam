-- PRJ-06 (11/12/2026, Guillaume) · the type of a project task (Document, Application, Contract, Ask, Training, Aircraft, Risk / MOC,
-- Decision, Other): a coloured tag before its title and a filter of the list. Empty = read from the linked object and the title.
alter table project_tasks add column if not exists kind text check (kind in ('document','application','contract','ask','training','aircraft','risk','decision','other'));
