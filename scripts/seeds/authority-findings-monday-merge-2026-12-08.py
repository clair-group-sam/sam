#!/usr/bin/env python3
"""08/12 · After the reset and the import from METEOR, the work recorded in Monday « Compliance Software » for each authority finding
(our root cause and plan sent to the authority, its decisions, the proof, the finding sheet, the audit) is merged back onto the findings
that came from METEOR, matched by the authority's reference. A Monday finding with no METEOR line (FSTD evaluation remarks #174637-A / -B)
is recreated as it was. Builds supabase/migrations/20261208110000_authority_findings_monday_merge.sql."""
import json, re, runpy, sys, io, contextlib
root = sys.argv[1]
A = json.load(open(f"{root}/scripts/seeds/monday-compliance-software-2026-11-10.json"))["audits"]
src = open(f"{root}/scripts/seeds/authority-audits-monday-2026-11-10.py").read()
ns = {}; exec(src.split("def q(")[0], ns)          # audits, findings, A (decision map), M (Monday file root)
DEC = {f[1]: f for f in ns["findings"]}; MAP = ns["A"]; M = ns["M"]
def q(v): return "null" if v is None else "'" + str(v).replace("'", "''") + "'"
LV = {"E1": "1", "E2": "2", "R": "obs"}
OWN = {"Compliance": "CMM", "FSTD": "FSTDM", "ATO": "HT", "TEC": "MAM"}
out = [__doc__.replace('"""', "").strip().replace("\n", "\n-- ").join(["-- ", ""]),
       "create or replace function pg_temp.nextnum(e text, y int) returns text language sql as $$ select 'FND-' || e || '-' || y || '-' || lpad((coalesce(max((regexp_match(number, '-(\\d+)$'))[1]::int), 0) + 1)::text, 3, '0') from findings where entity::text = e and number like 'FND-' || e || '-' || y || '-%' $$;"]
for a in A:
    if "CIVIL" not in a["group"].upper(): continue
    E = "ASTFR" if a["type"] == "TEC" else "ASFFR"
    auth = (a.get("auditor") or "").split(" (")[0].strip() or None
    for f in a.get("findings", []):
        ref = f["ref"]; d = DEC.get(ref)
        rca, pac, prf, proof, closed_on, note, file, st = (MAP[d[2]], MAP[d[3]], MAP[d[4]], d[5], d[6], d[7], d[8], d[9]) if d else (None,) * 8
        closed = st in ("Closed", "Vu") or f["status"] in ("Closed", "Vu"); con = closed_on or f.get("closed_on")
        where = f"entity = {q(E)} and source = 'authority' and authority_ref = {q(ref)}"
        sets = [f"audit_id = coalesce(audit_id, (select id from audits where entity = {q(E)} and number = {q(a['ref'])} limit 1))", f"audit_ref = {q(a['ref'])}",
                f"owner_role = coalesce({q(OWN.get(f.get('dept')))}, owner_role)", f"requirement = coalesce(requirement, {q(f.get('regulation'))})"]
        if d: sets += [f"authority_rca = {q(rca)}", f"authority_pac = {q(pac)}", f"authority_proof = {q(prf)}", f"proof = {q(proof)}", f"finding_file = {q(M + file) if file else 'finding_file'}"] + ([f"extension_reason = {q(note)}"] if note else [])
        if closed: sets += [f"status = 'closed'", f"closed_at = coalesce(closed_at, {q((con or '2024-12-16') + 'T12:00:00Z')}::timestamptz)", f"effective_closed_on = coalesce(effective_closed_on, {q(con)}::date)",
                            f"closed_note = coalesce(closed_note, {q('Closed in Monday « Compliance Software »' + (' on ' + con if con else '') + (' — ' + st if st == 'Vu' else ''))})"]
        # a finding Monday holds and METEOR does not list: recreated
        out.append(f"insert into findings (entity, number, source, authority, authority_ref, audit_ref, level, requirement, title, description, owner_role, notified, due, status, imported_from) "
                   f"select {q(E)}, pg_temp.nextnum({q(E)}, {int((f.get('notified') or a.get('report') or '2025')[:4])}), 'authority', {q(auth)}, {q(ref)}, {q(a['ref'])}, {q(LV.get(f.get('level'), '2'))}, {q(f.get('regulation'))}, {q(f['title'][:300])}, {q(f.get('description'))}, "
                   f"coalesce({q(OWN.get(f.get('dept')))}, 'CMM'), {q(f.get('notified'))}::date, {q(f.get('due'))}::date, 'open', {q('Monday Compliance Software · subitem ' + f['id'])} where not exists (select 1 from findings where {where});")
        out.append(f"update findings set {', '.join(sets)} where {where};")
        if f.get("root_cause"):
            at = (f.get("notified") or a.get("report") or a.get("end") or "2025-01-01") + "T12:00:00Z"
            out.append(f"insert into finding_rounds (finding_id, stage, n, root_cause, comment, answered_at, via, decision, decided_at, note) select id, 'full', 1, {q(f['root_cause'])}, {q(f.get('pac'))}, {q(at)}::timestamptz, 'import', 'accepted', {q(at)}::timestamptz, "
                       f"'Root cause and plan sent to the authority, from Monday (Compliance Software)' from findings where {where} and not exists (select 1 from finding_rounds r where r.finding_id = findings.id);")
            out.append(f"update findings set status = 'accepted' where {where} and status = 'open';")
out.append("-- the Inbox tasks of findings now closed are no longer due\ndelete from tasks where status = 'open' and kind in ('finding','finding_review','finding_closure','status_review') and ref_id in (select id from findings where source = 'authority' and status = 'closed');")
open(f"{root}/supabase/migrations/20261208110000_authority_findings_monday_merge.sql", "w").write("\n".join(out) + "\n")
print(len(out))
