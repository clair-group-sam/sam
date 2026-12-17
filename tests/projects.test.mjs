// Tests of the project fixes of 11/12/2026 (T7-AVG). Run: npm test   (node --experimental-strip-types --test tests/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plateOf, authorityOf } from "../lib/app-plate.ts";
import { guessPivot } from "../lib/pivot-guess.ts";
import { parseLenient, mergeChanges } from "../lib/plan-merge.ts";
import { guessKind, TASK_KINDS } from "../lib/task-kind.ts";
import { answerDecision, judgeAssumption, brief, decisionOf, assumptionOf } from "../lib/project-brief.ts";
const page = readFileSync(new URL("../app/(app)/proj/boards/[id]/page.tsx", import.meta.url), "utf8");
const actions = readFileSync(new URL("../app/(app)/proj/boards/actions.ts", import.meta.url), "utf8");

test("1 · a verdict reaches the server: one action per button, no name/value to lose", () => {
  assert.doesNotMatch(page, /name="v"/, "no button carries the verdict in name/value");
  for (const a of ["judgeAssumptionTrue", "judgeAssumptionNotTrue", "judgeAssumptionToChange"]) { assert.match(page, new RegExp(`formAction=\\{${a}\\}`)); assert.match(actions, new RegExp(`export async function ${a}\\(`)); }
  const d = "Summary.\n\nAssumptions: A pilot holds the rating. [not reviewed]\nSMAR accepts English. [not reviewed]";
  const x = judgeAssumption(judgeAssumption(d, 0, "ok", ""), 1, "no", "French only");
  const v = brief(x).assumptions.map((l) => assumptionOf(l).v);
  assert.deepEqual(v, ["confirmed", "rejected: French only"]);
  assert.equal(v.filter((s) => /^(confirm|reject|chang)/i.test(s)).length, 2, "the counter of assumptions confirmed or rejected follows");
});

test("2 · the authority comes from the form: SM xx = SMAR, CAD / CAME / SPA = TM-CAD", () => {
  assert.equal(authorityOf({ title: "SM 15: Licence validation for pilots" }, "TM-CAD", "TM-CAD"), "SMAR");
  assert.equal(authorityOf({ title: "SM 09, SM 76A, SM 100: Equipment forms" }, "TM-CAD", "TM-CAD"), "SMAR");
  assert.equal(authorityOf({ title: "CAD 289: Amended NCC declaration" }, null, "TM-CAD"), "TM-CAD");
  assert.equal(authorityOf({ title: "CAME revision: addition of T7-AVG to the CAMO fleet" }, null, "TM-CAD"), "TM-CAD");
  assert.equal(authorityOf({ title: "SPA: Specific approval application to TM-CAD" }, null, "TM-CAD"), "TM-CAD");
  assert.match(page, /authorityOf\(/, "the page (plates and time line) uses it");
});

test("3 · grouped forms are shown with all their numbers and the official name", () => {
  assert.deepEqual(plateOf("SM 64A: Nominated Airworthiness Coordinator", "x"), { plate: "SM 64A", name: "Nominated Airworthiness Coordinator" });
  assert.deepEqual(plateOf("SM 09, SM 76A, SM 100: Equipment forms: ELT, CAR OPS 2A equipment statement, radio", "x"), { plate: "SM 09 · SM 76A · SM 100", name: "Equipment forms: ELT, CAR OPS 2A equipment statement, radio" });
  assert.deepEqual(plateOf("Form SM 113: Application for registration", "x"), { plate: "SM 113", name: "Application for registration" });
  assert.equal(plateOf("CAME revision: addition of T7-AVG", "CAME").plate, "CAME");
  const mig = readFileSync(new URL("../supabase/migrations/20261211100000_t7avg_fixes.sql", import.meta.url), "utf8");
  assert.match(mig, /Nominated Airworthiness Coordinator/); assert.match(mig, /Equipment forms: ELT, CAR OPS 2A equipment statement, radio/); assert.match(mig, /certificate of airworthiness/i);
});

test("4 · a rework cut before the end is repaired, and merged as changes", () => {
  const cut = '{"summary":"S","add":[{"key":"a1","title":"Add one","phase":"p1"},{"key":"a2","title":"Add tw';
  const r = parseLenient(cut); assert.ok(r); assert.equal(r.add.length, 1);
  const cur = { summary: "old", risks: [], assumptions: ["x"], questions: ["q"], phases: [{ key: "p1", label: "One" }], tasks: Array.from({ length: 45 }, (_, i) => ({ key: `t${i}`, phase: "p1", title: `Task ${i}`, deps: i ? [`t${i - 1}`] : [] })) };
  const next = mergeChanges(cur, { add: [{ key: "n1", title: "New", phase: "p1", deps: ["t3"] }], change: [{ key: "t2", days: 9 }, { key: "t0", title: "locked, not changed" }], drop: ["t5", "t0"] }, new Set(["t0"]));
  assert.equal(next.tasks.length, 45); assert.equal(next.tasks.find((t) => t.key === "t2").days, 9);
  assert.equal(next.tasks.find((t) => t.key === "t0").title, "Task 0"); assert.ok(!next.tasks.some((t) => t.key === "t5"));
  assert.deepEqual(next.tasks.find((t) => t.key === "t6").deps, [], "a dropped task leaves the others' after");
  assert.equal(next.summary, "old"); assert.deepEqual(next.questions, ["q"]);
  const pp = readFileSync(new URL("../lib/project-rework.ts", import.meta.url), "utf8"); assert.match(pp, /parseLenient/); assert.match(pp, /mergeChanges/);
});

test("5 · an answer shows at once: the action sends back to the page, freshly drawn", () => {
  const body = actions.slice(actions.indexOf("export async function answerDecisionLine"), actions.indexOf("export async function answerDecisionLine") + 1400);
  assert.match(body, /redirect\(`\/proj\/boards\/\$\{p\.id\}/);
  const d = "S.\n\nDecisions: Is the contract signed? (open)";
  assert.deepEqual(decisionOf(brief(answerDecision(d, 0, "Yes")).decisions[0]), { q: "Is the contract signed?", a: "Yes", open: false });
});

test("6 · the aircraft is read from the title when the settings are empty", () => {
  assert.deepEqual(guessPivot("Integration of Global XRS T7-AVG operated NCC by Astonjet Ltd"), { aircraft_type: "BD-700-1A10", aircraft_reg: "T7-AVG" });
  assert.deepEqual(guessPivot("Integration of the 4th Citation Latitude — 9H-ASJ"), { aircraft_type: "680A", aircraft_reg: "9H-ASJ" });
  assert.deepEqual(guessPivot("Revision of the MSM, OM-A chapter 1"), {});
  assert.match(readFileSync(new URL("../app/(app)/proj/boards/plan/actions.ts", import.meta.url), "utf8"), /guessPivot\(/, "set at creation");
});

test("7 · deleting a task asks first, and the button stands apart from Save", () => {
  assert.doesNotMatch(page, /formAction=\{deleteTask\} title="Delete this task">Delete<\/button>/);
  assert.match(page, /<ConfirmButton formAction=\{deleteTask\} yes="Delete for good" message=\{`Delete “/); // 16/12 · asked in the page
});

test("8 · the milestones of the project line say what they are on hover, grouped by day", () => {
  assert.match(page, /className="ptip" role="tooltip"/);
  assert.match(page, /markGroups\.map/);
  assert.doesNotMatch(page, /<div className="pline" aria-hidden="true">/, "the line is readable, also with the keyboard");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.pline \.pm:hover \.ptip/); assert.match(css, /\.card:has\(\.pline\)\{overflow:visible\}/);
});

test("9 · the project line shows the internal tasks of the critical path, ticked ones kept in green", () => {
  assert.match(page, /critOpen = tasks\.filter\(\(t\) => t\.link_kind !== "authority_file"/);
  assert.match(page, /taskGroups\.map/); assert.match(page, /"dot" \+ \(all \? " done"/);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.pline \.dot\.done/);
});

test("10 · a task line has one action (Start / Mark done) and « ⋯ » (16/12, replaces the To do / In progress / Done control of 11/12)", () => {
  for (const a of ["setTaskTodo", "setTaskInProgress", "setTaskDone"]) { assert.match(actions, new RegExp(`export async function ${a}\\(`)); }
  assert.match(page, /t\.status === "todo" \? <form>[\s\S]{0,200}formAction=\{setTaskInProgress\}/); assert.match(page, /formAction=\{setTaskDone\} className="btn sm primary">Mark done<\/button>/);
  assert.doesNotMatch(page, /className="seg" aria-label="State of the task"/);
  assert.doesNotMatch(page, /className=\{"chk" \+ \(t\.status === "done"/, "the left checkbox is gone");
  assert.doesNotMatch(page, /<select name="status" className="inp" defaultValue=\{t\.status\}/, "no list of six states in the task edit form (the project keeps its own status)");
  assert.match(page, /More options: detail, phase, linked object, what it waits for/);
  assert.match(page, /Not needed for this project/);
});

test("11 · applications in the order they are sent, those not needed at the bottom and hatched", () => {
  assert.match(page, /Number\(a\.status === "not_needed"\) - Number\(b\.status === "not_needed"\) \|\| sendAt\(a\)\.localeCompare\(sendAt\(b\)\)/);
  assert.match(page, /submitted_at \?\? a\.sent_at \?\? proj\.get\(a\.id\)!\.start/);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.appc\.off\{opacity:1;[^}]*repeating-linear-gradient\(135deg/);
});

test("12 · a task in progress is highlighted in light orange, a done one in green", () => {
  assert.match(page, /going \? \["In progress", "mp-ip"\]/); // 17/12 · a coloured status pill, as on Monday
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.stpill\.mp-ip\{background:#fdab3d\}/); assert.match(css, /\.stpill\.mp-done\{background:#00c875\}/); // stpill / mp-: « mpill » and « todo » are taken elsewhere in the CSS (menu) 
});

test("13 · each task has a type (tag and filter), given by S.A.M. or read from its title", () => {
  assert.deepEqual(TASK_KINDS, ["document", "application", "contract", "ask", "training", "aircraft", "risk", "decision", "other"]);
  const k = (title, link_kind = null, kind = null) => guessKind({ title, link_kind, kind });
  assert.equal(k("Ask SMAR: confirm form sequence, inspection need and lead time"), "ask");
  assert.equal(k("Confirm go, scope and first-flight date for T7-AVG under NCC"), "decision");
  assert.equal(k("Sign management agreement: no CAT, operated as NCC"), "contract");
  assert.equal(k("Qualify the pilots on BD-700"), "training");
  assert.equal(k("Revise OM-A for the T7"), "document");
  assert.equal(k("Anything", "manual"), "document"); assert.equal(k("Anything", "moc"), "risk");
  assert.equal(k("Assemble ownership and UBO chain evidence for SM 01A"), "application");
  assert.equal(k("Obtain the Bombardier documentation for S/N 9351"), "aircraft");
  assert.equal(k("Fly first NCC flight of T7-AVG operated by Astonjet Ltd"), "aircraft");
  assert.equal(k("Ask SMAR", null, "contract"), "contract", "the type set by hand wins");
  assert.equal(k("Get TM-CAD written confirmation that the T7-AVG MEL is approved by SMAR only"), "ask");
  assert.equal(k("File TM-CAD specific approvals for T7-AVG", "certificate"), "application");
  assert.equal(k("Have the new owner appoint the San Marino domiciled representative for SM 27"), "application");
  assert.equal(k("Check all approvals held and release T7-AVG for its first NCC flight"), "decision");
  assert.equal(k("Sign San Marino CAMO contract for T7-AVG"), "contract");
  assert.match(readFileSync(new URL("../lib/authority-board.ts", import.meta.url), "utf8"), /plateOf\(a\.title, a\.link_ref \?\? authority\)/, "without a form number the plate is the authority it goes to");
  assert.match(page, /className="ktag"/); assert.match(page, /href=\{qs\(\{ kind: k \}\)\}/); assert.match(page, /<select name="kind"/);
  assert.match(readFileSync(new URL("../lib/project-plan.ts", import.meta.url), "utf8"), /- kind: what the task is/);
});

test("14 · no fees in projects; the routes are keyed by today's entity codes", () => {
  for (const f of ["../lib/project-plan.ts", "../lib/project-rework.ts"]) assert.match(readFileSync(new URL(f, import.meta.url), "utf8"), /No task about fees/);
  const m = readFileSync(new URL("../supabase/migrations/20261211180000_routes_keys_fees.sql", import.meta.url), "utf8");
  assert.match(m, /when 'AJD' then 'ASJMT'/); assert.match(m, /record fees/); assert.match(m, /kind = 'other'/);
});

test("15 · S.A.M. keeps no right on any mailbox: identity only at sign-in, no token kept, no draft created", () => {
  const login = readFileSync(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  const cb = readFileSync(new URL("../app/auth/callback/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(login, /Mail\.ReadWrite|Mail\.Read/); assert.doesNotMatch(cb, /saveTokens/);
  assert.match(readFileSync(new URL("../supabase/migrations/20261212100000_drop_graph_tokens.sql", import.meta.url), "utf8"), /drop table if exists graph_tokens/);
});

test("16 · after a rework, what an answer settled joins the record; what is open stays open", async () => {
  const { mergeBrief } = await import("../lib/project-brief.ts");
  const d = "Old.\n\nAssumptions: SMAR accepts English. [not reviewed]\nPilots hold the rating. [confirmed]\n\nDecisions: Is the CAMO contract signed? (open)\nWhich base? → LFPB";
  const x = mergeBrief(d, { summary: "New.", questions: ["How many pilots?"], assumptions: [], risks: ["Late docs"] },
    [{ question: "Is the CAMO contract signed?", answer: "Yes, 02/12", from: "Ask SMAR: confirm…" }], [{ assumption: "SMAR accepts English.", verdict: "confirmed", from: "Ask SMAR" }]);
  const b = brief(x);
  assert.deepEqual(b.decisions.map((l) => decisionOf(l).open), [false, false, true]);
  assert.match(b.decisions[1], /Is the CAMO contract signed\? → Yes, 02\/12 \(from Ask SMAR/);
  assert.equal(b.assumptions.length, 2); assert.ok(b.assumptions.every((l) => !/not reviewed/.test(l)));
  assert.equal(b.summary[0], "New.");
});

test("17 · the brief S.A.M. hands to the owner's Claude: SMAR by e-mail (draft, never sent), TM-CAD on Centrik with the skill", async () => {
  const { claudeBrief, addressesFor, subjectFor } = await import("../lib/claude-brief.ts");
  const SMAR = { code: "SMAR", name: "San Marino CAA", channel: "email", portal_name: null, portal_url: null, email_to: "registration@smar.aero", email_cc: ["operations@smar.aero"], contact_name: "Marco Stefanelli", form_emails: { "SM 15": "licensing@smar.aero" }, skills: {}, notes: null };
  assert.deepEqual(addressesFor(SMAR, "SM 15"), { to: ["licensing@smar.aero"], cc: ["operations@smar.aero"] });
  assert.deepEqual(addressesFor(SMAR, "SM 09 · SM 76A · SM 100").to, ["registration@smar.aero"]);
  assert.equal(subjectFor({ reg: "T7-AVG", plate: "SM 15", name: "Licence validation for pilots" }), "T7-AVG – Form SM 15 – Licence validation for pilots");
  const base = { entityName: "Astonjet Ltd", reg: "T7-AVG", aircraftType: "BD-700-1A10", project: "T7", plate: "SM 15", name: "Licence validation for pilots", detail: null, typeCode: null, authorityCode: "SMAR", prepared: [{ title: "Ask SMAR", answer: "OK" }], documents: [{ name: "lic.pdf", url: "https://sam/api/files/evidence/x" }], signer: { name: "Guillaume FOURNIE", post: "Compliance Monitoring Manager" } };
  const m = claudeBrief({ ...base, authority: SMAR });
  assert.match(m, /DRAFT in my Outlook\. Do NOT send it/); assert.match(m, /To: licensing@smar\.aero/); assert.match(m, /Cc: operations@smar\.aero/); assert.match(m, /Subject: T7-AVG – Form SM 15 – Licence validation for pilots/); assert.match(m, /lic\.pdf: https/);
  const TM = { ...SMAR, code: "TM-CAD", channel: "portal", portal_name: "Centrik TM-CAD", portal_url: "https://tmcad.centrik.net", skills: { "*": "tmcad-omd-submission" } };
  const t = claudeBrief({ ...base, authority: TM, plate: "CAME", name: "CAME revision" });
  assert.match(t, /with my skill « tmcad-omd-submission »/); assert.match(t, /NEVER click Submit/); assert.doesNotMatch(t, /Outlook/);
});

test("18 · answered decisions and reviewed assumptions fold apart; an Ask task is done with its answer, then S.A.M. proposes", () => {
  assert.match(page, /className="pdone"><summary>Answered/); assert.match(page, /className="pdone"><summary>Reviewed/);
  assert.match(page, /: oc \? <details className="askdone">/); // 16/12 (9HMAF) · an Ask, a decision or a question
  assert.match(actions, /export async function setAskDone\(/); assert.match(actions, /\?answer=\$\{task\.id\}#rework/);
  assert.match(page, /<ProjectRework auto=\{autoRework\}/);
  const rw = readFileSync(new URL("../lib/project-rework.ts", import.meta.url), "utf8");
  assert.match(rw, /Answers received to the "Ask" tasks/); assert.match(rw, /"settled":\[/);
  assert.match(page, /s\.superadmin && active && !off && !granted/, "the brief for Claude: super admin only");
  assert.match(actions, /export async function markAppSent\(/);
});

test("19 · answers since the last rework are counted; a rework or a discard clears them; the Inbox has a line meanwhile", async () => {
  const { pendingOf } = await import("../lib/rework-pending.ts");
  const L = [{ action: "project_decision_answered", at: "2026-12-12T09:00" }, { action: "project_reworked_with_sam", at: "2026-12-12T10:00" }, { action: "project_assumption_judged", at: "2026-12-12T11:00" }, { action: "task_answered", at: "2026-12-12T12:00" }];
  assert.equal(pendingOf(L), 2);
  assert.equal(pendingOf([...L, { action: "project_rework_dismissed", at: "2026-12-12T13:00" }]), 0);
  assert.equal(pendingOf(L.slice(0, 1)), 1);
  assert.equal((actions.match(/await syncReworkTask\(db, p\);/g) ?? []).length, 3, "after an answer, a verdict and an Ask answer");
  assert.match(page, /pending=\{pendingN\}/); assert.match(page, /pendingN = mayEdit \? await syncReworkTask\(db, p\)/, "answers given before the deploy also reach the Inbox");
  assert.match(readFileSync(new URL("../lib/inbox.ts", import.meta.url), "utf8"), /project_rework: \["Project, to rework"/);
});

test("20 · every task has a reference <project code>-<number>, shown on the line, the card, the time line, the Inbox and the brief", async () => {
  const { taskRef } = await import("../lib/task-ref.ts");
  assert.equal(taskRef("T7AVG", 14), "T7AVG-014"); assert.equal(taskRef("T7AVG", null), ""); assert.equal(taskRef(null, 3), "");
  const mig = readFileSync(new URL("../supabase/migrations/20261212140000_task_refs.sql", import.meta.url), "utf8");
  assert.match(mig, /aircraft_reg/); assert.match(mig, /create trigger project_tasks_num before insert/); assert.match(mig, /unique index if not exists project_tasks_num_unique/);
  assert.match(page, /<div className="mc-ref mono">\{ref\}<\/div>/); assert.match(page, /ref: taskRef\(p\.code, a\.num\)/);
  assert.match(readFileSync(new URL("../lib/inbox.ts", import.meta.url), "utf8"), /taskRef\(/);
});

test("21 · the application cards say « Prepare the application (e-mail / Centrik TM-CAD …) »", () => {
  assert.match(page, /`Prepare the application \(\$\{au\?\.channel === "email" \? "e-mail"/); assert.doesNotMatch(page, /Prepare the e-mail for Claude|Prepare for Claude/);
});

/* ---- 14/12/2026 · T7-AVG, points constatés du 11 au 14/12 ---- */
const rwlib = readFileSync(new URL("../lib/project-rework.ts", import.meta.url), "utf8");
const rwact = readFileSync(new URL("../app/(app)/proj/boards/rework-actions.ts", import.meta.url), "utf8");
const rwui = readFileSync(new URL("../components/ProjectRework.tsx", import.meta.url), "utf8");
const upd = actions.slice(actions.indexOf("export async function updateTask("), actions.indexOf("export async function deleteTask("));
const P = (tasks) => ({ summary: "s", risks: [], assumptions: [], questions: [], phases: [{ key: "a", label: "A" }], tasks });
const T = (key, x = {}) => ({ key, phase: "a", title: key, deps: [], ...x });

test("22 · (1) « Depends on » is saved and an error is never swallowed; a started task takes a dependency the owner asks for", () => {
  assert.match(upd, /if \(del\.error\) fail\(`The "Depends on" could not be saved/); assert.match(upd, /if \(ins\.error\) fail\(/);
  assert.match(upd, /if \(up\.error\) fail\(`The task could not be saved/);
  assert.match(upd, /\.eq\("project_id", p\.id\)\.in\("id", deps\)/, "only tasks of the same project");
  // « Draft T7-AVG MEL » (in progress, locked) after « Compare EASA and Transport Canada MMEL »: the rework may add it
  const cur = P([T("collect"), T("compare"), T("draft_mel", { deps: ["collect"] })]);
  const out = mergeChanges(cur, { change: [{ key: "draft_mel", deps: ["collect", "compare"], title: "renamed", because: "owner asks", asked: true }] }, new Set(["draft_mel"]));
  const t = out.tasks.find((x) => x.key === "draft_mel");
  assert.deepEqual(t.deps, ["collect", "compare"]); assert.equal(t.title, "draft_mel", "a started task keeps its title");
  assert.deepEqual(mergeChanges(cur, { change: [{ key: "draft_mel", deps: ["compare"], asked: false }] }, new Set(["draft_mel"])).tasks.find((x) => x.key === "draft_mel").deps, ["collect"], "not asked: a started task is not touched");
  assert.match(rwlib, /if \(cur\.locked\.has\(t\.key\)\) \{ \/\/ started or done: only its "after" may change/);
});

test("23 · (2) « Linked object » set to none removes the link: kind, reference and object, nothing proposed to open", () => {
  assert.match(upd, /if \(!patch\.link_kind\) \{ patch\.link_id = null; patch\.link_ref = null; \}/);
  assert.match(page, /t\.link_kind === "manual" && !t\.link_id && canWork && open/, "the « open a revision » offer needs link_kind manual");
});

test("24 · (3) the summary of a rework is built on the tasks as they stand: status, done date, note, answer, decisions answered", () => {
  assert.match(rwlib, /status: x\?\.status \?\? "todo", \.\.\.\(x\?\.done_at \? \{ done_on: x\.done_at \}/);
  assert.match(rwlib, /note: cut\(x\?\.note, 240\)/); assert.match(rwlib, /answer: cut\(x\?\.answer, 240\)/); assert.match(rwlib, /decided, phases/);
  assert.match(rwlib, /a task with status "done" is done/); assert.match(rwlib, /never on the previous summary/);
  assert.match(rwlib, /const compact = compactOf\(cur, p\);/);
});

test("25 · (4) a title, detail or linked object corrected by hand is kept by the next reworks", () => {
  assert.match(upd, /\["title", "detail", "link_kind", "link_ref"\][\s\S]*patch\.owner_edited = true/);
  const mig = readFileSync(new URL("../supabase/migrations/20261214100000_task_owner_edited.sql", import.meta.url), "utf8");
  assert.match(mig, /add column if not exists owner_edited boolean not null default false/); assert.match(mig, /B\.09 NCC MEL/);
  const cur = P([T("mel", { title: "B.09 NCC MEL Global Express", detail: "hand", link_kind: "manual", link_ref: "MEL" })]);
  const out = mergeChanges(cur, { change: [{ key: "mel", title: "B.09 MEL Global Express (CAT)", detail: "old", days: 4 }] }, new Set(), new Set(["mel"]));
  assert.equal(out.tasks[0].title, "B.09 NCC MEL Global Express"); assert.equal(out.tasks[0].detail, "hand"); assert.equal(out.tasks[0].days, 4, "the rest may still change");
  assert.equal(out.tasks[0].link_ref, "MEL");
  assert.match(rwlib, /wording_kept: true/); assert.match(rwlib, /mergeChanges\(cur\.plan, raw, cur\.locked, cur\.wording\)/);
  assert.match(rwact, /const keep = cur\.wording\.has\(c\.key\)/);
});

test("26 · (5) « Change nothing else »: each change says why and whether it was asked; what was not asked is apart and not ticked", async () => {
  const { reasonsOf } = await import("../lib/plan-merge.ts");
  const why = reasonsOf({ change: [{ key: "sm64a", because: "suggestion", asked: false }, { key: "mel", because: "owner: MEL after MMEL" }], drop: ["x", { key: "y", because: "z", asked: false }] });
  assert.equal(why.get("sm64a").asked, false); assert.equal(why.get("mel").asked, true); assert.equal(why.get("x").asked, true); assert.equal(why.get("y").asked, false);
  assert.match(rwlib, /When it says "change nothing else" \(or the like\), return NOTHING beyond it/);
  assert.match(rwui, /setChg\(new Set\(x\.r\.change\.filter\(asked\)/); assert.match(rwui, /Not asked: suggestions of S\.A\.M\./);
  assert.equal(mergeChanges(P([T("a"), T("b")]), { drop: [{ key: "b", because: "z" }] }, new Set()).tasks.length, 1, "drop as objects");
});

test("27 · (6) a risk is closed by hand or by a rework, with its reason, and stays closed", async () => {
  const { closeRisk, reopenRisk, riskOf, mergeBrief } = await import("../lib/project-brief.ts");
  const d = "Summary.\n\nRisks: Bombardier documentation arrives late\nSMAR slow";
  const c = closeRisk(d, 0, "access received 10/12");
  assert.equal(brief(c).risks[0], "Bombardier documentation arrives late [closed: access received 10/12]");
  assert.deepEqual(riskOf(brief(c).risks[0]), { r: "Bombardier documentation arrives late", closed: true, why: "access received 10/12" });
  assert.equal(brief(reopenRisk(c, 0)).risks[0], "Bombardier documentation arrives late");
  // the rework lists it again: it stays closed; a risk the rework closes joins the closed ones
  const m = mergeBrief(c, { summary: "New.", questions: [], assumptions: [], risks: ["Bombardier documentation arrives late", "SMAR slow"] }, [], [], []);
  assert.deepEqual(brief(m).risks, ["SMAR slow", "Bombardier documentation arrives late [closed: access received 10/12]"]);
  const m2 = mergeBrief(d, { summary: "New.", questions: [], assumptions: [], risks: ["SMAR slow"] }, [], [], [{ risk: "Bombardier documentation arrives late", because: "access received 10/12" }]);
  assert.match(brief(m2).risks.join("|"), /Bombardier documentation arrives late \[closed: access received 10\/12\]/);
  assert.match(actions, /export async function closeRiskLine\(/); assert.match(page, /Close this risk/); assert.match(page, /<summary>Closed <span className="n">/);
  assert.match(rwlib, /"closed_risks":\[\{"risk"/); assert.match(rwact, /\(input\.closedRisks \?\? \[\]\)\.slice\(0, 8\)/);
});

test("28 · (7) « Apply what is ticked » never fails silently: no answer, an old build or a write error is said", async () => {
  const { actionResult, markStale, STALE_MSG } = await import("../lib/build-guard.ts");
  assert.deepEqual(actionResult({ ok: true }), { ok: true });
  assert.equal(actionResult(undefined).ok, false); assert.match(actionResult(undefined, "Not applied").error, /Not applied: S\.A\.M\. gave no answer/);
  markStale(); assert.equal(actionResult(undefined).error, STALE_MSG);
  assert.match(rwui, /const x = actionResult\(await applyRework\(/); assert.match(rwui, /setErr\(`Nothing was applied\. \$\{x\.error\}`\)/);
  assert.match(rwact, /if \(fails\.length\) return \{ ok: false, error: `Partly applied/);
  const guard = readFileSync(new URL("../components/ActionGuard.tsx", import.meta.url), "utf8");
  assert.match(guard, /document\.addEventListener\("submit", submit, true\)/); assert.match(guard, /fetch\("\/api\/health"/);
  assert.match(readFileSync(new URL("../app/(app)/layout.tsx", import.meta.url), "utf8"), /<ActionGuard build=\{/);
  assert.match(readFileSync(new URL("../app/api/health/route.ts", import.meta.url), "utf8"), /build: process\.env\.VERCEL_DEPLOYMENT_ID/);
});

test("29 · (8) an answer cut before its end is completed by further calls and merged, never left half", async () => {
  const { parseLenientInfo, mergeChangeSets } = await import("../lib/plan-merge.ts");
  const full = parseLenientInfo('{"add":[{"key":"a","title":"A"}]}'); assert.equal(full.cut, false);
  const cut = parseLenientInfo('{"summary":"S","add":[{"key":"a","title":"A"},{"key":"b","title":"B"},{"key":"c","ti');
  assert.equal(cut.cut, true); assert.deepEqual(cut.value.add.map((x) => x.key).slice(0, 2), ["a", "b"]);
  const m = mergeChangeSets(cut.value, { add: [{ key: "b", title: "B" }, { key: "c", title: "C" }], change: [{ key: "z", days: 2 }] });
  assert.deepEqual(m.add.filter((x) => x.title).map((x) => x.key), ["a", "b", "c"], "no double"); assert.equal(m.summary, "S"); assert.equal(m.change.length, 1);
  assert.match(rwlib, /YOUR PREVIOUS ANSWER WAS CUT BEFORE ITS END/); assert.match(rwlib, /if \(!wasCut\) break;/);
  assert.match(readFileSync(new URL("../lib/project-plan.ts", import.meta.url), "utf8"), /for \(let round = 1; cut && round < 4; round\+\+\)/);
});

test("30 · a task that waits for another (Later) can still be started: « Start »", () => {
  assert.match(page, /formAction=\{setTaskInProgress\} className="btn sm" title=\{later \? `Start now, before:/);
  const st = actions.slice(actions.indexOf("async function setTaskState("), actions.indexOf("export async function setAskDone("));
  assert.doesNotMatch(st, /openDeps|depends_on/, "the server does not refuse a task whose predecessors are open");
  assert.match(st, /if \(up\.error\) fail\(/);
});

test("31 · the compliance may start any task; the documents of the project fold; a red cross removes a document", async () => {
  const { isCompliancePost } = await import("../lib/compliance-posts.ts");
  assert.equal(isCompliancePost(["CMM"]), true); assert.equal(isCompliancePost(["CMS"]), true); assert.equal(isCompliancePost(["NPFO", "CREW"]), false);
  assert.match(actions, /if \(cmm \|\| owner \|\| isCompliancePost\(s\.roles\.map\(basePost\)\)\) return true;/);
  assert.match(page, /const mayWork = \(t: Task\) => mayEdit \|\| compliance \|\|/);
  const pf = readFileSync(new URL("../components/ProjectFiles.tsx", import.meta.url), "utf8");
  assert.match(pf, /<details className="card mb-4 pfiles"/); assert.match(pf, /className="pfx"[^\n]*>×<\/button>/); assert.doesNotMatch(pf, />remove<\/button>/);
});

/* ---- 14/12/2026 · a task never starts without an action of its owner (T7AVG-029, -052, -055) ---- */
const plib = readFileSync(new URL("../lib/projects.ts", import.meta.url), "utf8");
const links = plib.slice(plib.indexOf("export async function resolveLinks("), plib.indexOf("export async function instantiate("));

test("32 · (1) S.A.M. changes no status: no automatic In progress or Done from a linked object", () => {
  assert.doesNotMatch(links, /update\(\{[^}]*status:/, "resolveLinks writes the link only, never a status");
  assert.doesNotMatch(readFileSync(new URL("../app/(app)/safe/risk/actions.ts", import.meta.url), "utf8"), /update\(\{ status: "done"[^\n]*project_task_id/, "an approved MOC does not close the project task");
  const up = actions.slice(actions.indexOf("export async function uploadTaskFile("), actions.indexOf("export async function uploadTaskFile(") + 2000);
  assert.doesNotMatch(up.slice(0, up.indexOf("paths(p.id)")), /status: "in_progress"/, "attaching a document does not start the task");
  const bind = actions.slice(actions.indexOf("export async function bindFileToTask("), actions.indexOf("export async function bindFileToTask(") + 1200);
  assert.doesNotMatch(bind.slice(0, bind.indexOf("paths(p.id)")), /status: done/);
});

test("33 · (2) never a draft opened by S.A.M.: only « Start the draft now »; the owner is told it is ready", () => {
  assert.doesNotMatch(links, /openDraft|openFileForProjectTask/); assert.doesNotMatch(plib, /import \{ openDraft \}/);
  assert.match(page, /const links = await resolveLinks\(db, p, loaded\.tasks\);/); assert.doesNotMatch(page, /otherwise S\.A\.M\. opens it/);
  assert.match(readFileSync(new URL("../lib/inbox.ts", import.meta.url), "utf8"), /ready: start the draft of \$\{t\.link_ref\}\?/);
});

test("34 · (3) a draft open on a task not started: the task stays To do, the link says « draft open, task not started »", async () => {
  const { linkState, NOT_STARTED } = await import("../lib/link-state.ts");
  assert.equal(linkState({ done: false, state: "draft" }, { status: "todo" }).state, NOT_STARTED);
  assert.equal(NOT_STARTED, "draft open, task not started");
  assert.equal(linkState({ done: false, state: "draft" }, { status: "in_progress" }).state, "draft");
  assert.equal(linkState({ done: true, state: "published" }, { status: "in_progress" }).hint, "finished: mark the task done");
  assert.equal(linkState({ done: true, state: "published" }, { status: "done" }).hint, undefined);
  assert.match(links, /\.\.\.linkState\(\{ done: published, state: r\.step\.replace/);
});

test("35 · (4) a draft opened by mistake is detached or cancelled from the task, with a confirmation; T7AVG-029/-052/-055 corrected", () => {
  assert.match(actions, /export async function detachTaskLink\(/); assert.match(actions, /export async function cancelTaskDraft\(/);
  assert.match(actions, /if \(rev\.step !== "draft"\) fail\(/); assert.match(actions, /unlinked_ids: \[\.\.\.new Set/);
  assert.match(page, /<ConfirmButton formAction=\{detachTaskLink\}/); assert.match(page, /<ConfirmButton formAction=\{cancelTaskDraft\}/);
  assert.match(links, /!gone\.has\(x\.id\)/, "a detached draft is never bound again");
  const mig = readFileSync(new URL("../supabase/migrations/20261214160000_task_status_log.sql", import.meta.url), "utf8");
  assert.match(mig, /pt\.num in \(29, 52, 55\)/); assert.match(mig, /status = 'todo'/); assert.match(mig, /array_append\(pt\.unlinked_ids, pt\.link_id\)/);
});

test("36 · (5) a task can be linked to a manual still to create (code + title), whose creation page is prefilled", () => {
  assert.match(page, /name="link_title"/); assert.match(page, /list="pmanuals"/); assert.match(page, /<datalist id="pmanuals">/);
  assert.match(actions, /"phase_id", "link_title"\]/); assert.match(actions, /patch\.link_id = null; if \(typeof patch\.link_ref === "string"\)/, "another manual named: the old link goes");
  assert.match(actions, /if \(!m\) redirect\(`\/docs\/new\?entity=/);
  const np = readFileSync(new URL("../app/(app)/docs/new/page.tsx", import.meta.url), "utf8");
  assert.match(np, /defaultValue=\{\(codeQ \?\? ""\)/); assert.match(np, /defaultValue=\{\(titleQ \?\? ""\)/);
});

test("37 · (6) every change of status is logged: who, when, by hand or automatic", () => {
  const mig = readFileSync(new URL("../supabase/migrations/20261214160000_task_status_log.sql", import.meta.url), "utf8");
  assert.match(mig, /create table if not exists public\.project_task_status_log/); assert.match(mig, /if new\.status is distinct from old\.status then/);
  assert.match(mig, /case when new\.status_mode = 'manual' then 'manual' else 'auto' end/); assert.match(mig, /new\.status_by := null; new\.status_mode := null/);
  for (const f of ["setTaskState", "startTask", "tickTask"]) { const i = actions.indexOf(`async function ${f}(`); assert.match(actions.slice(i, i + 1500), /byHand\(s/, f); }
  assert.match(actions, /answered_at: now, updated_at: now, \.\.\.byHand\(s/); assert.match(upd, /if \(patch\.status\) Object\.assign\(patch, byHand\(s/);
  assert.match(page, /Status history \(\{L\.length\}\)/); assert.match(page, /<span className="pill amber">automatic<\/span>/);
});

/* ---- 16/12/2026 · (1) a filing task for each application, (2) each section readable for each user ---- */
const fsrv = readFileSync(new URL("../lib/filing-server.ts", import.meta.url), "utf8");
const css16 = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("38 · (1.1, 1.2) each application gets exactly one task « Prepare and file … »; a task that already does it is linked, never doubled", async () => {
  const { filingPlan, filingTitle } = await import("../lib/filing.ts");
  const T = (id, title, x = {}) => ({ id, title, status: "todo", owner_role: "CMM", link_kind: null, ...x });
  const A = (id, title, x = {}) => T(id, title, { link_kind: "authority_file", ...x });
  const tasks = [A("011", "SM 113, SM 01, SM 01A, SM 27: change of owner and operator"), T("013", "File updated San Marino registration documents for T7-AVG"),
    A("022", "SM 02: Certificate of airworthiness application"), T("023", "File San Marino CofA for T7-AVG"),
    A("015", "SM 64A: Nominated Airworthiness Coordinator", { owner_role: "NPCA" }), T("x", "Sign San Marino CAMO contract"),
    A("021", "SM 09, SM 76A, SM 100: Equipment forms"), T("pk", "Prepare CAP 08 App 1 inspection pack: AD, SB and STC lists"), A("038", "SM 16: Licence validation for engineers", { status: "not_needed" }),
    T("f48", "Prepare and file TrustFlight", { for_app: "048" }), A("048", "Electronic technical log prior acceptance")];
  const deps = [{ task_id: "013", depends_on: "011" }, { task_id: "023", depends_on: "022" }, { task_id: "015", depends_on: "x" }, { task_id: "021", depends_on: "pk" }]; // pk: a preparation, not the filing
  const plan = filingPlan(tasks, deps);
  assert.equal(plan.length, 6, "one line per application, the one not needed included");
  const m = Object.fromEntries(plan.map((r) => [r.app.id, `${r.mode}:${r.task?.id ?? ""}`]));
  assert.deepEqual(m, { "011": "link:013", "022": "link:023", "015": "create:", "021": "create:", "038": "create:", "048": "linked:f48" });
  assert.equal(new Set(plan.filter((r) => r.task).map((r) => r.task.id)).size, plan.filter((r) => r.task).length, "no task serves two applications");
  assert.equal(filingTitle(tasks[4], "SMAR"), "Prepare and file SM 64A to SMAR: Nominated Airworthiness Coordinator");
  assert.match(fsrv, /owner_role: app\.owner_role/); assert.match(fsrv, /days: days \?\? 2, due, kind: "application", for_app: app\.id/); // 16/12 (9HMAF) · the preparation time comes from the form assert.match(fsrv, /To attach: \$\{pieces\.join\("; "\)\}/);
  const mig = readFileSync(new URL("../supabase/migrations/20261216100000_filing_tasks.sql", import.meta.url), "utf8");
  assert.match(mig, /add column if not exists for_app uuid references public\.project_tasks\(id\) on delete set null/); assert.match(mig, /project_tasks_for_app_unique/);
  assert.match(actions, /if \(created && row\.link_kind === "authority_file"\)[\s\S]{0,200}createFiling\(/, "a new application comes with its filing task");
  assert.match(readFileSync(new URL("../app/(app)/proj/boards/rework-actions.ts", import.meta.url), "utf8"), /link_kind === "authority_file"\)\)[\s\S]{0,200}createFiling\(/);
});

test("39 · (1.3) one task for an application of several forms, with one item to tick per form", async () => {
  const { formsOf } = await import("../lib/filing.ts");
  assert.deepEqual(formsOf("SM 09, SM 76A, SM 100: Equipment forms"), ["SM 09", "SM 76A", "SM 100"]);
  assert.match(fsrv, /checks: forms\.length > 1 \? forms\.map\(\(f\) => \(\{ label: f, done: false \}\)\) : \[\]/);
  assert.match(actions, /export async function toggleFilingCheck\(/); assert.match(page, /className=\{"tcheck" \+ \(c\.done \? " on" : ""\)\}/);
});

test("40 · (1.4) statuses are only suggested between a filing task and its application, never applied", async () => {
  const { filingHint } = await import("../lib/filing.ts");
  assert.equal(filingHint({ status: "done" }, { status: "todo", sent_at: null }, false), "mark_filed");
  assert.equal(filingHint({ status: "done" }, { status: "in_progress", sent_at: "2026-12-20" }, false), null);
  assert.equal(filingHint({ status: "todo" }, { status: "not_needed" }, false), "not_needed");
  assert.equal(filingHint({ status: "in_progress" }, { status: "todo" }, false), null);
  assert.match(page, />Mark application as Filed\?<\/button>/); assert.match(page, />Application not needed: set this task Not needed\?<\/button>/);
  const cf = actions.slice(actions.indexOf("export async function createFilingTasks("), actions.indexOf("export async function toggleFilingCheck("));
  assert.doesNotMatch(cf, /status: "(in_progress|done|todo)"/, "the migration of a project changes no status");
  assert.doesNotMatch(fsrv.slice(fsrv.indexOf("export async function linkFiling(")), /status:/, "linking an existing task changes no status");
});

test("41 · (1.5) the application waits for its filing task, which waits for what the application waited for; the release task waits for every application", async () => {
  const { filingDeps } = await import("../lib/filing.ts");
  const d = [{ task_id: "app", depends_on: "a" }, { task_id: "app", depends_on: "b" }, { task_id: "013", depends_on: "app" }];
  assert.deepEqual(filingDeps("app", "013", d), { add: [{ task_id: "013", depends_on: "a" }, { task_id: "013", depends_on: "b" }, { task_id: "app", depends_on: "013" }], remove: [{ task_id: "013", depends_on: "app" }] });
  assert.match(actions, /const rel = opt\(formData, "release"\)/); assert.match(actions, /!upstream\(t\.id, D, fresh\)\.some\(\(u\) => u\.id === rel\)/, "no loop");
  assert.match(page, /wait for the \{releaseMissing\} application/);
});

test("42 · (1.6) existing projects: the missing filing tasks are listed and created only once validated", () => {
  assert.match(page, /<form action=\{createFilingTasks\}/); assert.match(page, />Create the missing filing tasks<\/button>/);
  assert.match(page, /name="pick" value=\{a\.id\} defaultChecked/); assert.match(actions, /if \(r\.mode === "linked" \|\| !picked\.has\(r\.app\.id\)\) continue;/);
});

test("43 · (2.1) « My work » first: the tasks and applications of the user's posts, a selector for another post or the whole project", () => {
  assert.match(page, /const who = whoQ === "all" \? "all" : whoQ && whoQ !== "me" && postsHere\.includes\(whoQ\) \? whoQ : whoQ === "me" \? \(hasMine \? "me" : "all"\) : whoDef === "me" && hasMine \? "me" : "all";/); // 17/12 · the owner and the CMM open the whole project
  assert.match(page, />My work<\/Link>/); assert.match(page, />Whole project<\/Link>/);
  assert.match(page, /const viewGroups = groups\.map\(\(g\) => \(\{ \.\.\.g, tasks: g\.tasks\.filter\(inView\) \}\)\)/);
  assert.match(page, /const fview = \(r: FormRow\) => who === "all" \|\| inView\(r\.a\) \|\| \(!!r\.filing && inView\(r\.filing\)\)/, "the forms of the post too (17/12)");
});

test("44 · (2.2, 2.5) a section says where it stands on one line; tasks late → now → waiting → later, the done ones folded", () => {
  assert.match(page, /\{nowN\} to do now<\/b> · \{waitN\} waiting · \{doneN\} done/); assert.match(page, /next \{fr\(next\)\}/);
  assert.match(page, /t\.status === "done" \|\| t\.status === "not_needed" \? 4 : pj\.late \? 0 : readyIds\.has\(t\.id\) \? 1 : t\.status !== "todo" \? 2 : 3/);
  assert.match(page, /Show done \(\{closed\.length\}\)/);
});

test("45 · (2.3, 2.4, 2.6) a task: one short line, one action, the rest in « ⋯ »; Delete apart, red, confirmed in the page", () => {
  assert.match(page, /<div className="mrow mhead"><div>Task<\/div><div>Ref<\/div><div>Post<\/div><div>Status<\/div><div>Due<\/div>/, "the same columns for every task (17/12, Monday)");
  assert.match(page, /title=\{t\.status === "done" \? undefined : `\$\{fr\(pj\.start\)\} → \$\{fr\(pj\.end\)\}/, "the date alone, the span on hover");
  assert.match(page, /title="Critical path: a day lost here moves the end of the project"/); assert.doesNotMatch(page, /sets the end date/);
  assert.match(page, /<Lazy className="more tmenu" summary="⋯"/); assert.match(page, /className="mdel"/);
  assert.match(page, /`Waits for: \$\{openDs\.map/); assert.match(page, /\{line2 && <div className="mdetail">/, "the details behind « ⋯ »");
  assert.match(page, /className="tclip"/);
  const cb = readFileSync(new URL("../components/ConfirmButton.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(cb, /window\.confirm/); assert.match(cb, /role="alertdialog"/);
});

test("46 · (2.7, 2.8) an application card: forms · authority · date · post · step, its « To file » list ticked from the tasks; official form names", async () => {
  const { appName, officialName } = await import("../lib/filing.ts");
  assert.equal(officialName("SM 64A"), "Nominated Airworthiness Coordinator"); assert.equal(officialName("SM 04"), "Designated Airspace Approval (GA)");
  assert.equal(appName("SM 30: San Marino specific approval application"), "CPDLC Approval"); assert.equal(appName("CAD 289: NCC declaration"), "NCC declaration", "a form S.A.M. does not know keeps its name");
  assert.match(page, /<div className="eyebrow">To file<\/div>/); assert.match(page, /\{taskRef\(p\.code, r\.filing\.num\) \|\| "Filing task"\}/); assert.match(page, /w\.status === "done" \? "ok" : ""/);
  assert.match(page, /<div key=\{a\.id\} id=\{`a-\$\{a\.id\}`\} className=\{"mrow f8"/, "one row per form; the long description behind « ⋯ »");
  assert.match(readFileSync(new URL("../supabase/migrations/20261216100000_filing_tasks.sql", import.meta.url), "utf8"), /'SM 04: Designated Airspace Approval \(GA\)'/);
});

test("47 · (2.9) the forms of a task are put in the page only when its menu is opened", () => {
  const lz = readFileSync(new URL("../components/Lazy.tsx", import.meta.url), "utf8");
  assert.match(lz, /\{open && children\}/);
  const row = page.slice(page.indexOf("const taskRow = (t: Task) =>"), page.indexOf("return (\n    <>"));
  assert.ok(row.indexOf('<form action={updateTask} className="grid grid-cols-6') > row.indexOf("<Lazy "), "the edit form is inside the lazy menu");
  assert.match(css16, /\.trow\.t3 \.tl1\{display:flex/);
  assert.match(css16, /\.trow\.t3 \.tl2\{flex-wrap:nowrap;overflow:hidden;white-space:nowrap\}/, "the second line stays one line (16/12, checked on T7AVG-029/055)");
  assert.match(css16, /\.trow\.t3 \.tact \.btn,[^{]*\{padding:3px 11px/, "the action does not make the first line taller");
});

/* ---- 16/12/2026 · « Authorities – Forms & Exchanges » ---- */
const board16 = readFileSync(new URL("../lib/authority-board.ts", import.meta.url), "utf8");
const aact = readFileSync(new URL("../app/(app)/proj/boards/authority-actions.ts", import.meta.url), "utf8");
const mig16 = readFileSync(new URL("../supabase/migrations/20261216160000_authority_exchanges.sql", import.meta.url), "utf8");

test("48 · (1.1, 1.3) one block per authority, in the order of the project (dragged), forms then exchanges, folds remembered", async () => {
  const { orderAuthorities } = await import("../lib/authority-forms.ts");
  assert.deepEqual(orderAuthorities(["TM-CAD", "SMAR"], ["SMAR", "TM-CAD"]), ["SMAR", "TM-CAD"]);
  assert.deepEqual(orderAuthorities(["TM-CAD", "SMAR", "DSAC"], ["SMAR"]), ["SMAR", "TM-CAD", "DSAC"], "a new authority goes at the end");
  assert.match(mig16, /add column if not exists authority_order text\[\]/); assert.match(mig16, /array\['SMAR', 'TM-CAD'\] where id::text like '80f3ce01-%'/);
  // 17/12 (Guillaume) · not a tab of its own: a section « Forms & authorities » after the departments, one group per authority, forms then exchanges
  assert.match(page, /\{view === "tasks" && formsSection\}/); assert.match(page, /<span className="dname">Forms &amp; authorities<\/span>/);
  assert.match(page, /<div>Form<\/div><div>Ref<\/div><div>Post<\/div><div>Preparation<\/div><div>Sent\?<\/div>[\s\S]*<div>Exchange<\/div>/);
  assert.doesNotMatch(page, /Authorities – Forms &amp; Exchanges<\/Link>/);
});

test("49 · (1.2, 4.2) the block says channel, contact and where things stand; the same counters in one table for all authorities", async () => {
  const { countersOf } = await import("../lib/authority-forms.ts");
  const c = countersOf([{ step: "To prepare", due: "2026-12-21" }, { step: "Preparing", due: "2026-12-24" }, { step: "Filed", due: null }, { step: "Granted", due: null }, { step: "Not needed", due: "2026-12-01" }], [{ status: "Asked" }, { status: "Answered" }, { status: "To ask" }]);
  assert.deepEqual(c, { toPrepare: 2, filed: 1, granted: 1, open: 2, next: "2026-12-21" });
  assert.match(page, /\{c\.toPrepare\} to prepare · \{c\.filed\} sent · \{c\.granted\} granted · \{c\.open\} open/); assert.match(page, /\{au\?\.contact_name \?\? "no contact/);
  assert.doesNotMatch(mig16, /Stefanelli|Bilgen/, "names of people are entered in References › Authorities, not written in the code");
});

test("50 · (2.1, 2.2, 2.5) forms by theme, with their step; those not needed grey at the bottom of their theme", async () => {
  const { themeOf, stepOf } = await import("../lib/authority-forms.ts");
  const th = (title) => themeOf({ title });
  assert.equal(th("SM 113, SM 01, SM 01A, SM 27: change of owner"), "Registry & owner"); assert.equal(th("SM 64A: Nominated Airworthiness Coordinator"), "Airworthiness");
  assert.equal(th("SM 09, SM 76A, SM 100: Equipment forms"), "Airworthiness"); assert.equal(th("SMAR: Electronic technical log prior acceptance"), "Airworthiness");
  assert.equal(th("CAME: CAME revision: addition of T7-AVG"), "Airworthiness"); assert.equal(th("SM 03: MEL approval"), "Operations"); assert.equal(th("CAD 289: NCC declaration"), "Operations");
  assert.equal(th("SM 15: Licence validation for pilots"), "Licences"); assert.equal(themeOf({ title: "SM 03: MEL", theme: "Airworthiness" }), "Airworthiness", "set by hand wins");
  assert.equal(stepOf({ status: "todo" }, null, { status: "todo" }), "To prepare"); assert.equal(stepOf({ status: "todo" }, null, { status: "in_progress" }), "Preparing");
  assert.equal(stepOf({ status: "in_progress", sent_at: "2026-12-20" }, null, null), "Filed"); assert.equal(stepOf({ status: "todo" }, { stage: "remarks" }, null), "With the authority");
  assert.equal(stepOf({ status: "done" }, null, null), "Granted"); assert.equal(stepOf({ status: "not_needed" }, null, null), "Not needed");
  assert.match(board16, /Number\(x\.step === "Not needed"\) - Number\(y\.step === "Not needed"\)/); assert.match(page, /Number\(x\.step === "Not needed"\) - Number\(y\.step === "Not needed"\)/, "not needed at the bottom of the authority");
});

test("51 · (2.3, 2.4) a form line opens on its pieces, what it waits for, its filing task, its documents; the same subject with the other authority is linked", async () => {
  const { twinsOf } = await import("../lib/authority-forms.ts");
  const tw = twinsOf([{ f: { id: "030", title: "SM 03: MEL approval" }, authority: "SMAR" }, { f: { id: "mel", title: "MEL approval by TM-CAD" }, authority: "TM-CAD" }, { f: { id: "047", title: "SM 138: PBCS approval" }, authority: "SMAR" }, { f: { id: "035", title: "SPA: Specific approval application to TM-CAD: LVTO and PBCS" }, authority: "TM-CAD" }, { f: { id: "015", title: "SM 64A: Nominated Airworthiness Coordinator" }, authority: "SMAR" }]);
  assert.deepEqual(tw.get("030"), [{ id: "mel", authority: "TM-CAD" }]); assert.deepEqual(tw.get("047"), [{ id: "035", authority: "TM-CAD" }]); assert.equal(tw.get("015"), undefined);
  assert.match(page, />also \{x\.authority\}<\/a>/); assert.match(page, /<div className="eyebrow">Waits for<\/div>/); assert.match(page, /<div className="eyebrow">Documents<\/div>/);
});

test("52 · (3.1–3.3) exchanges: the Ask tasks addressed to the authority (one data, also in Tasks), an Ask to two authorities in both blocks", async () => {
  const { exchangeAuthorities, exchangeStatus } = await import("../lib/authority-forms.ts");
  assert.deepEqual(exchangeAuthorities("Ask SMAR and TM-CAD to accept one harmonised T7-AVG MEL"), ["SMAR", "TM-CAD"]);
  assert.deepEqual(exchangeAuthorities("Get TM-CAD written confirmation that the T7-AVG MEL is approved by SMAR only"), ["SMAR", "TM-CAD"]);
  assert.deepEqual(exchangeAuthorities("Ask TM-CAD: is the NCC declaration still active?"), ["TM-CAD"]);
  assert.deepEqual(exchangeAuthorities("Ask SMAR and TM-CAD to accept one harmonised MEL (most restrictive of EASA and TC MMEL)"), ["SMAR", "TM-CAD"], "EASA named, not asked"); assert.deepEqual(exchangeAuthorities("Ask EASA about the MMEL"), ["EASA"]);
  assert.equal(exchangeStatus({ status: "todo" }), "To ask"); assert.equal(exchangeStatus({ status: "in_progress" }), "Asked"); assert.equal(exchangeStatus({ status: "done", answer: "Yes" }), "Answered"); assert.equal(exchangeStatus({ status: "done" }), "Answered", "done with the answer in its note (T7AVG-043)");
  assert.equal(plateOf("SM 04, SM 05, SM 06, SM 30, SM 138: Specific approvals", "X").plate, "SM 04 · SM 05 · SM 06 · SM 30 · SM 138", "five forms filed together keep their plate");
  assert.match(board16, /tasks\.filter\(\(t\) => guessKind\(t\) === "ask"\)/); assert.match(board16, /asks\.filter\(\(x\) => x\.to\.includes\(code\)\)/);
  assert.match(page, /one data with the task: answering it here or there is the same/);
});

test("53 · (3.4, 3.5) « + Add an exchange »; an answer changes nothing by itself: it counts for the rework, S.A.M. proposes", async () => {
  const { pendingOf } = await import("../lib/rework-pending.ts");
  assert.equal(pendingOf([{ action: "project_exchange_answered", at: "2026-12-16T10:00" }]), 1);
  assert.match(mig16, /create table if not exists public\.project_exchanges/); assert.match(mig16, /status in \('to_ask', 'asked', 'answered'\)/);
  assert.match(aact, /export async function addExchange\(/); assert.match(aact, /export async function answerExchange\(/);
  assert.doesNotMatch(aact, /from\("project_tasks"\)\.update/, "an exchange never updates a task");
  assert.match(aact, /redirect\(`\/proj\/boards\/\$\{p\.id\}\?view=auth&exchange=\$\{ex\}#rework`\)/); assert.match(page, /const exAnswered = exchangeQ \?/);
  assert.match(page, />\+ Add an exchange<\/span>/);
});

test("54 · (4.1, 4.4) « My forms » and a filter by step; « Export this authority » to Excel or PDF", async () => {
  const { authorityCsv } = await import("../lib/authority-forms.ts");
  const csv = authorityCsv("SMAR", [{ ref: "T7AVG-015", plate: "SM 64A", title: "Nominated Airworthiness Coordinator", post: "NPCA", send: "21/12/2026", step: "To prepare", theme: "Airworthiness" }], [{ date: "11/12/2026", subject: "Ask", dir: "Asked", who: "", status: "Answered", answer: 'Yes, "active"' }]);
  assert.ok(csv.startsWith("﻿")); assert.match(csv, /"T7AVG-015";"SM 64A"/); assert.match(csv, /"Yes, ""active"""/);
  assert.match(page, /title="Export this authority \(Excel\)">Excel<\/a>/); assert.match(readFileSync(new URL("../app/(app)/proj/boards/[id]/authority/[code]/route.ts", import.meta.url), "utf8"), /format"\) !== "print"/);
});

test("55 · (5) the applications move without loss and no status changes; the old « Applications » card is gone", () => {
  assert.doesNotMatch(page, /<span className="eyebrow">Applications<\/span>/);
  assert.doesNotMatch(mig16, /status\s*=/, "the migration changes no status");
  assert.match(board16, /const apps = tasks\.filter\(\(t\) => t\.link_kind === "authority_file"\)/, "the same data: the applications of the project");
});

test("56 · T7-AVG: SM 113 / SM 01 + SM 01A / SM 27 split; SM 04 · 05 · 06 · 30 · 138 one application, only if untouched; no status changes", () => {
  const m = readFileSync(new URL("../supabase/migrations/20261216180000_t7avg_forms_regroup.sql", import.meta.url), "utf8");
  assert.match(m, /'SM 113: Change of Aircraft Details'/); assert.match(m, /'SM 01, SM 01A: Registration of Aircraft/); assert.match(m, /'SM 27: Domiciled Representative'/);
  assert.match(m, /and not exists \(select 1 from public\.project_tasks where id = any\(others\) and \(link_id is not null or sent_at is not null or status <> 'todo'\)\)/);
  assert.match(m, /update public\.project_task_files set task_id = g\.id where task_id = any\(others\)/, "documents kept");
  assert.doesNotMatch(m.replace(/status = 'todo'|status <> 'todo'|a\.status/g, ""), /set status|status =/, "no status set");
});

test("57 · (17/12) departments then « Forms & authorities », as on the Monday board; (16/12, 9HMAF) the task « Prepare and file » is with its department again", () => {
  assert.match(page, /const work = tasks\.filter\(\(t\) => t\.link_kind !== "authority_file" && !\(guessKind\(t\) === "ask" && exchangeAuthorities\(t\.title, t\.detail\)\.length\)\);/);
  assert.match(page, /const view = view0 === "auth" \? "tasks" : view0;/, "an old link to the tab still opens the page");
  assert.match(page, /<div className="grid gap-4 items-start">\s*<div className="grid gap-4">/, "full width");
  assert.match(css16, /\.mrow\{display:grid;grid-template-columns:minmax\(0,1fr\) 84px 70px 104px 84px 96px 30px/);
  assert.match(page, />Mark sent<\/button>/); assert.match(page, />Mark ready<\/button>/);
});

test("58 · (16/12) the head of a project: on hold, resume, close, open again; cancel or delete for good (super admin, confirmed)", () => {
  for (const a of ["holdProject", "resumeProject", "closeProject", "cancelProject", "deleteProject"]) assert.match(actions, new RegExp(`export async function ${a}\\(`));
  assert.match(page, /summary=\{<span className="btn">Actions ▾<\/span>\}/); assert.match(page, />‹ All projects<\/Link>/, "two buttons that do not look alike");
  const pa = readFileSync(new URL("../components/ProjectActions.tsx", import.meta.url), "utf8");
  for (const x of ["holdProject", "closeProject", "cancelProject", "deleteProject"]) assert.match(pa, new RegExp(`<HoldButton formAction=\\{${x}\\}`), `${x} is held to confirm`);
  assert.match(readFileSync(new URL("../app/(app)/proj/boards/page.tsx", import.meta.url), "utf8"), /<ProjectActions /, "the same actions in the list of projects");
  assert.match(actions, /if \(!s\.roles\.includes\("SUPERADMIN"\)\) fail\("Super admin only"\);/);
  assert.match(actions, /project_on_hold/);
});

test("59 · (16/12) lessons learned drafted by S.A.M. at closure; « New project from this one »; « Save as template » at any time", async () => {
  const { draftRex, swapReg } = await import("../lib/rex.ts");
  const T = (x) => ({ id: x.id, title: x.title, status: x.status ?? "done", days: x.days ?? null, started_at: x.s ?? null, done_at: x.d ?? null, created_at: x.c ?? "2026-12-10", link_kind: x.lk ?? null, sent_at: x.sent ?? null, answer: x.answer ?? null, owner_role: "CMM", not_needed_reason: x.nn ?? null });
  const txt = draftRex({ title: "P", started_at: "2026-12-10", created_at: "2026-12-10", target: "2027-01-31", end: "2027-02-10", authorityOf: () => "SMAR", askLike: (t) => /^Ask/.test(t.title),
    tasks: [T({ id: "1", title: "Sign CAMO contract", days: 5, s: "2026-12-10", d: "2026-12-30" }), T({ id: "2", title: "SM 13: Maintenance programme", lk: "authority_file", sent: "2026-12-20", d: "2027-01-12" }),
      T({ id: "3", title: "Ask SMAR: lead times", answer: "15 working days" }), T({ id: "4", title: "Get the UBO", status: "not_needed", nn: "already filed" }), T({ id: "5", title: "Upload CofR to TM-CAD", status: "todo", c: "2026-12-20" })],
    closedRisks: [{ r: "Bombardier documentation late", why: "access 10/12" }], openRisks: ["SMAR slow"] });
  assert.match(txt, /10 days late/); assert.match(txt, /Sign CAMO contract: 20 days for 5 planned/); assert.match(txt, /SMAR: 23 days on average/);
  assert.match(txt, /Ask SMAR: lead times.*15 working days/); assert.match(txt, /Closed: Bombardier documentation late \(access 10\/12\)/); assert.match(txt, /Upload CofR to TM-CAD/); assert.match(txt, /Get the UBO: already filed/);
  assert.equal(swapReg("Reissue OM-C for T7-AVG; T7AVG pack", "T7-AVG", "T7-AVX"), "Reissue OM-C for T7-AVX; T7AVX pack");
  assert.match(actions, /export async function duplicateProject\(/); assert.match(actions, /checks: \(t\.checks \?\? \[\]\)\.map\(\(c\) => \(\{ label: c\.label, done: false \}\)\)/, "everything starts again");
  assert.doesNotMatch(actions.slice(actions.indexOf("export async function duplicateProject("), actions.indexOf("async function setProjectStatus(")), /status: t\.status|answer: t\.answer|due: t\.due/, "no status, answer or date copied");
  { const pa = readFileSync(new URL("../components/ProjectActions.tsx", import.meta.url), "utf8"); assert.match(pa, />New project from this one…<\/span>/); assert.match(pa, />Save as template…<\/span>/); } assert.match(page, /defaultValue=\{p\.lessons \?\? \(mayEdit \? rexDraft : ""\)\}/);
  assert.match(actions, /if \(to === "closed"\) redirect\(`\/proj\/boards\/\$\{p\.id\}#lessons`\)/);
});

test("60 · (16/12) aircraft templates say CAT or NCC: new type, type already operated and removal, each in CAT and in NCC", () => {
  const m = readFileSync(new URL("../supabase/migrations/20261216200000_aircraft_templates_cat_ncc.sql", import.meta.url), "utf8");
  for (const n of ["Aircraft addition — new type — CAT", "Aircraft addition — type already operated — CAT", "Aircraft addition — new type — NCC", "Aircraft addition — type already operated — NCC", "Aircraft removal — CAT", "Aircraft removal — NCC"]) assert.ok(m.includes(`'${n}'`), n);
  assert.match(m, /"title": "NCC declaration \(aircraft added, SPA declared\)"[^}]*"link_kind": "authority_file", "link_ref": "NCC"/);
  assert.match(m, /"title": "NCC declaration — aircraft removed"/); assert.match(m, /"title": "Operations specifications variation — removal"/);
  assert.doesNotMatch(m.split("insert into").slice(1).join(""), /fee/i, "no fees in the tasks of the templates"); assert.match(m, /replace\(tasks::text, ', fees recorded', ''\)/);
});

test("61 · (16/12) one bank of templates for AJD and ASJ; a task (or a checklist item) can be for some AOCs only", async () => {
  const { tasksFor } = await import("../lib/template-filter.ts");
  const t = [{ key: "reg", deps: [] }, { key: "came", deps: ["reg"], entities: ["ASJMT"] }, { key: "app_came", deps: ["came"], entities: ["ASJMT"] }, { key: "eis", deps: ["app_came", "reg"] }];
  assert.deepEqual(tasksFor(t, "ASJMT").map((x) => x.key), ["reg", "came", "app_came", "eis"]);
  const asj = tasksFor(t, "ASJFR"); assert.deepEqual(asj.map((x) => x.key), ["reg", "eis"]); assert.deepEqual(asj.find((x) => x.key === "eis").deps, ["reg"], "what waited for a task left out waits for what it waited for");
  assert.match(readFileSync(new URL("../lib/projects.ts", import.meta.url), "utf8"), /tasks: tasksFor\(tpl0\.tasks, entity\)/);
  assert.match(actions, /instantiate\(db, p\.id, tpl, p\.entity\)/);
  const m = readFileSync(new URL("../supabase/migrations/20261216210000_templates_per_aoc.sql", import.meta.url), "utf8");
  assert.match(m, /\(e->>'link_ref'\) in \('CAME', 'AMP', 'CAMO-VAR'\)/); assert.match(m, /"entities": \["ASJFR"\]/); assert.doesNotMatch(m + readFileSync(new URL("../supabase/migrations/20261216200000_aircraft_templates_cat_ncc.sql", import.meta.url), "utf8"), /'(AJD|ASJ|ASF|TEC)'/, "today's entity codes (renamed 29/10)");
  assert.match(readFileSync(new URL("../lib/authority.ts", import.meta.url), "utf8"), /export const checklistFor = /);
});

// ---- 16/12/2026 (Guillaume, 9HMAF) · the forms of a project are edited as a whole, and the end of the project follows them ----
import { leadTimeFor, inheritWaits, inheritPost, downstreamOf } from "../lib/filing.ts";
import { project as projectChain, projectedEnd as chainEnd } from "../lib/projection.ts";
const serverLib = readFileSync(new URL("../lib/filing-server.ts", import.meta.url), "utf8");

test("F1 · « + Add a form » and « Edit the form » carry the post, the authority, the phase, the preparation, the lead time and « Waits for »", () => {
  for (const a of ["addForm", "saveForm"]) { assert.match(actions, new RegExp(`export async function ${a}\\(`)); assert.match(page, new RegExp(`action=\\{${a}\\}`)); }
  for (const f of ["owner_role", "authority", "phase_id", "prep_days", "lead_days", "depends_on", "link_ref", "title"]) assert.match(page.slice(page.indexOf("const formFields"), page.indexOf("const formRow")), new RegExp(`name="${f}"`), `field ${f}`);
  assert.match(page, /Edit the form/);
  assert.doesNotMatch(page, /action=\{addTask\}[^>]*>\s*<input type="hidden" name="id"[^>]*><input type="hidden" name="link_kind" value="authority_file"/, "a form is no longer added with a title and a reference only");
});

test("F2 · the authority chosen on the form wins over what S.A.M. reads", () => {
  assert.equal(authorityOf({ title: "SM 02: Application for the Issue of a C of A", authority: "TM-CAD" }, null, "TM-CAD"), "TM-CAD");
  assert.equal(authorityOf({ title: "SM 02: Application for the Issue of a C of A", authority: null }, null, "TM-CAD"), "SMAR");
  assert.equal(authorityOf({ title: "Certificate of airworthiness", authority: " SMAR " }, null, "TM-CAD"), "SMAR");
});

test("F3 · the task « Prepare and file » takes the post and the « Waits for » of its form, and keeps what was set on it by hand", () => {
  assert.equal(inheritPost("CMM", "NPCA", "CMM"), "NPCA", "same post as the form: it follows");
  assert.equal(inheritPost("CMM", "NPCA", null), "NPCA");
  assert.equal(inheritPost("CMM", "NPCA", "CAMO"), "CAMO", "given to another post by hand: kept");
  assert.deepEqual(inheritWaits(["a", "b"], ["b", "c"], ["a", "b", "x"]), { add: ["c"], remove: ["a"] }, "x was added by hand on the task: kept");
  assert.deepEqual(inheritWaits([], ["a"], ["a"]), { add: [], remove: [] });
  assert.match(serverLib, /patch\.due = null/, "its date is no longer fixed: it follows what it waits for");
  assert.match(actions, /createFiling\(db, p, app, null\)/, "nor when the missing filing tasks are created");
  assert.doesNotMatch(page, /!t\.for_app && !\(guessKind/, "it is listed with the tasks of its department");
});

test("F4 · a form cannot wait for what waits for it", () => {
  const deps = [{ task_id: "filing", depends_on: "t1" }, { task_id: "form", depends_on: "filing" }, { task_id: "next", depends_on: "form" }, { task_id: "last", depends_on: "next" }];
  assert.deepEqual([...downstreamOf(["form", "filing"], deps)].sort(), ["form", "last", "next"]);
});

test("F5 · the usual lead times: registration 6 weeks, CofA 11 weeks, aircraft added to the AOC 5 weeks", () => {
  assert.equal(leadTimeFor("SM 01: Application for Registration of Aircraft"), 42);
  assert.equal(leadTimeFor("Registration"), 42);
  assert.equal(leadTimeFor("COFA"), 77);
  assert.equal(leadTimeFor("SM 02: Application for the Issue of a C of A"), 77);
  assert.equal(leadTimeFor("OpSpecs: addition of the aircraft to the AOC"), 35);
  assert.equal(leadTimeFor("De-registration from the T7 register"), null);
  assert.equal(leadTimeFor("SM 03: Application for Minimum Equipment List Approval"), null);
});

test("F6 · the projected end follows tasks → form → decision of the authority → the tasks after it", () => {
  const T = (id, days, extra = {}) => ({ id, title: id, status: "todo", days, due: null, started_at: null, done_at: null, link_kind: null, ...extra });
  const start = "2027-06-01"; // in the future: no slide to today
  const tasks = [T("radiation", 10), T("other", 3),
    T("fileReg", 2, { for_app: "reg" }), T("reg", 42, { link_kind: "authority_file" }),
    T("fileCofa", 5, { for_app: "cofa" }), T("cofa", 77, { link_kind: "authority_file" }),
    T("fileOps", 2, { for_app: "ops" }), T("ops", 35, { link_kind: "authority_file" }), T("release", 1)];
  const D = (a, b) => ({ task_id: a, depends_on: b });
  const deps = [D("fileReg", "radiation"), D("reg", "radiation"), D("reg", "fileReg"), D("fileCofa", "reg"), D("cofa", "reg"), D("cofa", "fileCofa"), D("fileOps", "cofa"), D("ops", "cofa"), D("ops", "fileOps"), D("release", "ops")];
  const pj = projectChain(tasks, deps, start);
  const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  assert.equal(pj.get("reg").start, plus(start, 12), "to send = the last task waited for + the preparation");
  assert.equal(pj.get("reg").end, plus(start, 54), "decision = sent + lead time");
  assert.equal(pj.get("fileCofa").start, plus(start, 54), "the next form is prepared once the first is granted");
  assert.equal(pj.get("cofa").end, plus(start, 54 + 5 + 77));
  assert.equal(chainEnd(tasks, pj), plus(start, 54 + 82 + 2 + 35 + 1));
  for (const id of ["radiation", "fileReg", "reg", "fileCofa", "cofa", "fileOps", "ops", "release"]) assert.equal(pj.get(id).critical, true, `${id} on the critical path`);
  assert.equal(pj.get("other").critical, false);
});

// ---- 16/12/2026 (Guillaume, 9HMAF) · a decision or a question is closed with its outcome, and the project follows ----
import { outcomeOf } from "../lib/task-kind.ts";
test("O1 · decisions, Ask tasks and tasks worded as a question need an outcome; ordinary work and forms do not", () => {
  assert.equal(outcomeOf({ title: "Decide whether the XRS is operated as Same Type" }), "decision");
  assert.equal(outcomeOf({ title: "Anything", kind: "decision" }), "decision");
  assert.equal(outcomeOf({ title: "Ask TM-CAD: is the XRS handled as Same Type as Global Express 9H-SOC?" }), "answer");
  assert.equal(outcomeOf({ title: "Check whether the MSM needs a change for this aircraft" }), "answer");
  assert.equal(outcomeOf({ title: "Check whether LIFUS or a LIFUS waiver is needed for the crew" }), "answer");
  assert.equal(outcomeOf({ title: "Confirm if an FSTD user approval is needed" }), "answer");
  assert.equal(outcomeOf({ title: "Is a new MEL needed?" }), "answer");
  assert.equal(outcomeOf({ title: "Sign LOI with the owner" }), null);
  assert.equal(outcomeOf({ title: "Check flight report after import" }), null);
  assert.equal(outcomeOf({ title: "Prepare and file COFA to TM-CAD: is it needed?", for_app: "x" }), null);
  assert.equal(outcomeOf({ title: "Decide the MEL revision", link_kind: "manual" }), null, "bound to an object: the object is its outcome");
});
test("O2 · no way to « done » skips the outcome: the three actions check it, the line and the card ask for it", () => {
  assert.equal((actions.match(/needOutcome\(task\)/g) ?? []).length, 3, "updateTask, tickTask and setTaskState");
  assert.match(actions, /function needOutcome\(task: Task\) \{ const o = outcomeOf\(task\); if \(o && !\(task\.answer \?\? ""\)\.trim\(\)\) fail\(/);
  assert.match(actions, /audit\(db, s, p, "task_answered", \{ task: task\.title, answer, outcome: o \}\)/, "counted as an answer waiting for a rework");
  assert.match(page, /: oc \? <details className="askdone">/); assert.match(page, /outcomeOf\(t\) \? <a className="btn primary" href=\{`#t-\$\{t\.id\}`\}/);
  assert.match(page, /done without an outcome/); assert.match(page, /"Decision taken on" : "Answer to"/, "S.A.M. is told which it is");
});

test("O3 · the form of « Mark done… » hangs under its button (it was drawn out of sight since the rows are a grid)", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.askdone\{position:relative/); assert.match(css, /\.morepanel \.askform,\.mgrp>\.askform\{position:static/);
});

// ---- 16/12/2026 (Guillaume, 9HMAF) · one answer gave « 5 to change, 16 no longer needed »: the project was cut at 60 tasks ----
test("R1 · a project of more than 60 tasks is reworked whole: what S.A.M. did not name is neither changed nor dropped", async () => {
  const { sanitizePlan } = await import("../lib/project-plan.ts").catch(() => ({ sanitizePlan: null }));
  const planSrc = readFileSync(new URL("../lib/project-plan.ts", import.meta.url), "utf8"), rw = readFileSync(new URL("../lib/project-rework.ts", import.meta.url), "utf8"), ra = readFileSync(new URL("../app/(app)/proj/boards/rework-actions.ts", import.meta.url), "utf8");
  assert.match(planSrc, /known: \{ posts: Set<string>; manuals: Set<string>; types: Set<string> \} \| null, max = 60\): Plan/); assert.match(planSrc, /if \(tasks\.length >= max\) break;/);
  assert.match(rw, /sanitizePlan\(mergeChanges\(cur\.plan, raw, cur\.locked, cur\.wording\), ctx, Infinity\)/, "the proposal");
  assert.match(ra, /sanitizePlan\(input\.plan, null, Infinity\)/, "and what is applied");
  assert.match(ra, /diff\(cur, r\.plan, r\.why, new Set\(r\.why\.keys\(\)\)\)/, "only the keys S.A.M. named");
  assert.match(rw, /&& named\(t\.key\)\)\.map\(/, "a task not named is never « no longer needed »");
  if (sanitizePlan) { // when the module loads without its aliases
    const tasks = Array.from({ length: 78 }, (_, i) => ({ key: `t${i}`, phase: "p", title: `Task ${i}`, deps: i ? [`t${i - 1}`] : [] }));
    assert.equal(sanitizePlan({ phases: [{ key: "p", label: "P" }], tasks }, null).tasks.length, 60, "a new plan stays capped");
    const whole = sanitizePlan({ phases: [{ key: "p", label: "P" }], tasks: [...tasks, { key: "msm", phase: "p", title: "Revise the MSM: FDM section", deps: [] }] }, null, Infinity);
    assert.equal(whole.tasks.length, 79); assert.deepEqual(whole.tasks[77].deps, ["t76"], "the links to the tasks after the 60th are kept");
  }
});

// ---- 17/12/2026 (Guillaume, 9HMAF) · « Ask S.A.M. » on a decision or a question: an analysis from the texts held, on request ----
test("A1 · S.A.M. is held to the texts it was given: an unknown cite is dropped, « the texts answer » without a cite is not accepted", async () => {
  const { parseAnswer, parseScout, subjectOf, sourcesBlock } = await import("../lib/project-ask.ts");
  const src = [{ id: "R1", kind: "rule", ref: "ORO.GEN.130", title: "Changes related to an AOC holder", text: "Any change affecting…", href: "/reg/ear/air-operations?code=ORO.GEN.130", version: "Air Ops rev 21" }, { id: "M1", kind: "manual", ref: "MSM 1.4", title: "Changes", text: "…", href: "/docs/manual/x", version: "Rev 12" }];
  const ok = parseAnswer('Here: {"verdict":"rules","answer":"Prior approval is needed.","reasoning":"R1 says so.","missing":"","cites":[{"id":"R1","quote":"shall require prior approval"},{"id":"R9","quote":"invented"},{"id":"[M1]","quote":"see 1.4"}]}', src);
  assert.equal(ok.verdict, "rules"); assert.deepEqual(ok.cites.map((c) => c.ref), ["ORO.GEN.130", "MSM 1.4"]); assert.equal(ok.cites[0].href, "/reg/ear/air-operations?code=ORO.GEN.130");
  const bare = parseAnswer('{"verdict":"rules","answer":"Yes.","reasoning":"I know it.","cites":[{"id":"R7","quote":"x"}]}', src);
  assert.equal(bare.verdict, "depends", "no cite left: not « the texts answer »"); assert.equal(bare.answer, "", "and no ready answer"); assert.match(bare.missing, /could not point/);
  const internal = parseAnswer('{"verdict":"internal","answer":"Six pilots.","reasoning":"A choice of the organisation.","missing":"","cites":[]}', src);
  assert.equal(internal.verdict, "internal"); assert.equal(internal.answer, "", "an internal decision is never answered for the organisation");
  assert.equal(parseAnswer("not json", src).verdict, "no_text");
  const sc = parseScout('{"nature":"mixed","codes":["AMC1 ORO.GEN.130(b)","oro.gen.130","made up code","CAMO.A.130","145.A.30"],"words":["prior approval","a","FDM"],"why":"Changes to the management system."}');
  assert.deepEqual(sc.codes, ["ORO.GEN.130", "CAMO.A.130", "145.A.30"]); assert.deepEqual(sc.words, ["prior approval", "fdm"]); assert.equal(sc.nature, "mixed");
  assert.equal(parseScout("nothing").nature, "regulatory"); assert.deepEqual(parseScout("nothing").codes, []);
  assert.equal(subjectOf("  Does the MSM   need approval? (open)"), "does the msm need approval?");
  assert.equal(sourcesBlock(src, 60).used.length, 0, "the budget is kept"); assert.equal(sourcesBlock(src).used.length, 2);
});
test("A2 · « Ask S.A.M. » is on request, reads the question from the project, and writes nothing in the project but its record", () => {
  const act = readFileSync(new URL("../app/(app)/proj/boards/ask-actions.ts", import.meta.url), "utf8"), comp = readFileSync(new URL("../components/AskSam.tsx", import.meta.url), "utf8");
  const pg = readFileSync(new URL("../app/(app)/proj/boards/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(pg, /<AskSam key=\{q\}[^>]*mayAsk=\{mayEdit && open\} folded=\{!open\}/, "under each decision"); assert.match(pg, /<AskSam [^>]*taskId=\{t\.id\}[^>]*scope="form"/, "and in the outcome of a question task");
  assert.match(act, /decisions\.map\(\(x\) => decisionOf\(x\)\.q\)\.find\(\(q\) => subjectOf\(q\) === want\)/, "the decision is found in the summary, not taken from the browser");
  assert.match(act, /await supabaseServer\(\); \/\/ row-level security/, "the manuals are read with the rights of the person");
  assert.match(act, /SOURCES \(the only texts you may use\)/); assert.match(act, /scout\.nature === "internal"/, "no text and an internal choice: said, not answered");
  assert.doesNotMatch(act, /from\("projects"\)\.update|from\("project_tasks"\)\.update/, "the analysis changes nothing in the project");
  assert.doesNotMatch(comp, /useEffect/, "never asked on its own"); assert.match(comp, /Use this answer/); assert.match(comp, /You decide\./);
});
test("A3 · an analysis cut before its end or wrapped in a fence is still read; one that cannot be read is an error, never a verdict", async () => {
  const { parseAnswer, obj } = await import("../lib/project-ask.ts");
  const src = [{ id: "R1", kind: "rule", ref: "ORO.GEN.130", title: "", text: "x", href: null }];
  const cut = parseAnswer('```json\n{"verdict":"depends","answer":"","reasoning":"R1 frames it.","missing":"The procedure approved.","cites":[{"id":"R1","quote":"prior approval"},{"id":"R1","quo', src);
  assert.equal(cut.read, true); assert.equal(cut.verdict, "depends"); assert.equal(cut.cites.length, 1);
  assert.equal(parseAnswer("I cannot answer.", src).read, false); assert.deepEqual(obj("no json"), {});
  const act = readFileSync(new URL("../app/(app)/proj/boards/ask-actions.ts", import.meta.url), "utf8");
  assert.match(act, /if \(!parsed\.read\) \{/); assert.match(act, /project_question_analysis_unread/);
});
test("A4 · the analysis names its references: « R2 » and « M3 » become the rule and the chapter they stand for", async () => {
  const { parseAnswer } = await import("../lib/project-ask.ts");
  const src = [{ id: "R1", kind: "rule", ref: "ORO.GEN.130", title: "", text: "x", href: null }, { id: "M1", kind: "manual", ref: "MSM 1.7", title: "", text: "x", href: null }];
  const a = parseAnswer('{"verdict":"depends","reasoning":"Prior approval applies (R1). The manual lists them [M1]. R9 is unknown.","missing":"See M1.","cites":[{"id":"R1","quote":"q"}]}', src);
  assert.equal(a.reasoning, "Prior approval applies (ORO.GEN.130). The manual lists them MSM 1.7. R9 is unknown."); assert.equal(a.missing, "See MSM 1.7.");
});
test("W1 · the owner of the project and the CMM open « Whole project » by default; the others open « My work »", () => {
  const pg = readFileSync(new URL("../app/(app)/proj/boards/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(pg, /const whoDef = cmm \|\| owner \? "all" : "me";/); assert.match(pg, /if \(w !== whoDef\) u\.set\("who", w\);/, "« My work » stays reachable for them: its link carries who=me");
});
test("T1 · the line of a project shows when each application must be sent (hollow diamond), not only its decision", () => {
  const pg = readFileSync(new URL("../app/(app)/proj/boards/[id]/page.tsx", import.meta.url), "utf8"), g = readFileSync(new URL("../components/Gantt.tsx", import.meta.url), "utf8");
  assert.match(pg, /const send = !sentOn && done \? null : \{ \.\.\.decision, kind: "send" as const/); assert.match(pg, /late: !sentOn && sendDay < t0/, "one not sent after its day is shown late");
  assert.match(pg, /y\.kind === "send" \? \(y\.done \? "Sent" : "To send"\) : y\.done \? "Granted" : "Decision expected"/); assert.match(pg, /<i className="dia send" \/>to send/);
  assert.match(g, /className="gms send" style=\{\{ left: x\(p\.start\) \}\} title=\{`To send \$\{fr\(p\.start\)\}`\}/, "and in the Timeline tab");
});
test("A5 · asked how something is filed, S.A.M. also reads our own practice: this project's forms, the kinds of application, those already filed", async () => {
  const act = readFileSync(new URL("../app/(app)/proj/boards/ask-actions.ts", import.meta.url), "utf8"), lib = readFileSync(new URL("../lib/project-ask.ts", import.meta.url), "utf8");
  assert.match(act, /ref: "This project", title: "its applications and what each is sent with"/); assert.match(act, /from\("authority_file_types"\)/); assert.match(act, /from\("authority_files"\)[^\n]*\.eq\("entity", p\.entity\)/);
  assert.match(act, /sources\.splice\(nRules, 0, \.\.\.practice\)/); assert.match(lib, /is first a question of PRACTICE/);
  const { parseAnswer } = await import("../lib/project-ask.ts");
  const a = parseAnswer('{"verdict":"rules","answer":"Sent within the AOC variation (P1).","reasoning":"P1 lists the MSM.","missing":"","cites":[{"id":"P1","quote":"MSM revised with the type"}]}', [{ id: "P1", kind: "practice", ref: "Application type AC-NEW", title: "Aircraft addition", text: "x", href: "/proj/auth" }]);
  assert.equal(a.cites[0].kind, "practice"); assert.equal(a.answer, "Sent within the AOC variation (Application type AC-NEW).");
});
test("T2 · the days to send sit on their own row under the line, the decisions stay on it", () => {
  const pg = readFileSync(new URL("../app/(app)/proj/boards/[id]/page.tsx", import.meta.url), "utf8"), css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(pg, /\(\["decision", "send"\] as const\)\.flatMap\(\(kind\) =>/); assert.match(pg, /"pm " \+ \(g\.kind === "send" \? "ps " : ""\)/); assert.match(css, /\.pline \.pm\.ps\{top:36px\}/);
});
test("F7 · a form can be set as not needed from its own panel, with the reason; its task « Prepare and file » follows", () => {
  const pg = readFileSync(new URL("../app/(app)/proj/boards/[id]/page.tsx", import.meta.url), "utf8"), act = readFileSync(new URL("../app/(app)/proj/boards/actions.ts", import.meta.url), "utf8");
  assert.match(pg, /name="task_id" value=\{a\.id\} \/><input type="hidden" name="status" value="not_needed" \/>/); assert.match(pg, />Set the form as not needed<\/button>/);
  assert.match(act, /if \(patch\.status === "not_needed" && task\.link_kind === "authority_file"\) \{/); assert.match(act, /\.eq\("for_app", taskId\)\.neq\("status", "done"\)/);
});
