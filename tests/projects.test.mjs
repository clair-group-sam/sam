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
  assert.match(page, /<ConfirmButton formAction=\{deleteTask\} message=\{`Delete the task/);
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

test("10 · a task line has one control (To do / In progress / Done) and two tools, the edit form reduced", () => {
  for (const a of ["setTaskTodo", "setTaskInProgress", "setTaskDone"]) { assert.match(actions, new RegExp(`export async function ${a}\\(`)); }
  assert.match(page, /\["todo", "To do", setTaskTodo\], \["in_progress", "In progress", setTaskInProgress\], \["done", "Done", setTaskDone\]/);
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
  assert.match(page, /k === "in_progress" \? " ip"/); assert.match(page, /" isprog"/);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.trow\.t2\.isprog\{background:var\(--amber-s\)\}/); assert.match(css, /\.trow\.isdone\{background:var\(--green-s\)\}/);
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
  assert.match(page, /plateOf\(a\.title, a\.link_ref \?\? where/, "without a form number the plate is the authority it goes to");
  assert.match(page, /className="ktag"/); assert.match(page, /\?kind=\$\{k\}/); assert.match(page, /<select name="kind"/);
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
  assert.match(page, /guessKind\(t\) === "ask" && t\.status !== "done" && canWork && <details className="askdone">/);
  assert.match(actions, /export async function setAskDone\(/); assert.match(actions, /\?answer=\$\{task\.id\}#rework/);
  assert.match(page, /<ProjectRework auto=\{autoRework\}/);
  const rw = readFileSync(new URL("../lib/project-rework.ts", import.meta.url), "utf8");
  assert.match(rw, /Answers received to the "Ask" tasks/); assert.match(rw, /"settled":\[/);
  assert.match(page, /s\.superadmin && active && a\.status !== "not_needed" && !granted/, "the brief for Claude: super admin only");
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
  assert.match(page, /className="tref mono" title="Reference of the task"/); assert.match(page, /ref: taskRef\(p\.code, a\.num\)/);
  assert.match(readFileSync(new URL("../lib/inbox.ts", import.meta.url), "utf8"), /taskRef\(/);
});

test("21 · the application cards say « Prepare the application (e-mail / Centrik TM-CAD …) »", () => {
  assert.match(page, /`Prepare the application \(\$\{au\?\.channel === "email" \? "e-mail"/); assert.doesNotMatch(page, /Prepare the e-mail for Claude|Prepare for Claude/);
});
