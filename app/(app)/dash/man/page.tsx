import { fr } from "@/lib/dates";
import { redirect } from "next/navigation";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { Metric, PageHeader } from "@/components/Page";
import { ENT, ENT_COLOR, ENTS4 } from "@/lib/nav";
import { BASIS, DEPARTMENTS, MAIN_DEPARTMENT, WEEKS_AVAILABLE, WEEKS_COUNTED, availableYear, h, monthlyOf, totals, yearly, type MpReview, type MpStaff, type MpTask } from "@/lib/manpower";
import { recordReview, removeStaff, removeTask, saveStaff, saveTask } from "./actions";

/* MAN-01 · Dashboards › Manpower plan (09/12, Guillaume): S.A.M. replaces the form ENR-CM-12. Per entity and per department: what
 * there is to do and the hours it takes, the people there are, and the share of the department used.
 * MAN-06 · Part-IS is a department of its own, read apart from Compliance and Safety. */
export default async function Manpower() {
  const s = await getSession(); if (!s) redirect("/login");
  const db = supabaseAdmin();
  const ents = s.entity === "ALL" ? (s.group ? ENTS4 : s.entities) : [s.entity];
  const desk = s.role === "cmm" || s.roles.map(basePost).some((r) => ["CMM", "SM", "SUPERADMIN"].includes(r));
  const [{ data: td }, { data: sd }, { data: rd }] = await Promise.all([
    db.from("manpower_tasks").select("*").in("entity", ents).order("block_ord").order("theme_ord").order("ord"),
    db.from("manpower_staff").select("*").in("entity", ents).order("ord"),
    db.from("manpower_reviews").select("*").in("entity", ents).order("reviewed_on", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  const tasks = (td ?? []) as MpTask[], staff = (sd ?? []) as MpStaff[], reviews = (rd ?? []) as MpReview[];
  const num = { textAlign: "right" as const, whiteSpace: "nowrap" as const, fontVariantNumeric: "tabular-nums" as const };
  const rank = (d: string) => { const i = DEPARTMENTS.indexOf(d); return i < 0 ? 99 : i; };
  const usedHint = (t: ReturnType<typeof totals>) => (t.used === null ? "no position entered" : t.used > 100 ? "more work than people" : t.used > 85 ? "little room for the unplanned" : `${h(t.available - t.needed)} h of margin`);
  return (
    <>
      <PageHeader eyebrow="Management, Manpower plan" title="Manpower plan"
        tag={<span className="pill"><b>ENR-CM-12</b></span>}
        sub={`What each department has to do, the hours it takes and the people it has. A task counted per week is worth ${WEEKS_COUNTED} weeks a year; a person is available ${WEEKS_AVAILABLE} weeks a year. Part-IS is counted apart: its hours cannot be spent on audits or on flight safety. This page is the manpower plan: there is no other form to fill.`} />

      {ents.map((e) => {
        const Te = tasks.filter((x) => x.entity === e), Se = staff.filter((x) => x.entity === e), Re = reviews.filter((x) => x.entity === e);
        const depts = [...new Set([...Te.map((x) => x.department), ...Se.map((x) => x.department)])].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
        if (!depts.length) depts.push(MAIN_DEPARTMENT);
        const known = [...new Set([...DEPARTMENTS, ...depts])];
        return (
          <section key={e} className="mb-6">
            {ents.length > 1 && <h2 className="text-[20px] font-bold mb-3"><span className="entdot" style={{ background: ENT_COLOR[e] ?? "var(--field)" }} />{ENT[e]?.name ?? e}</h2>}
            {depts.length > 1 && <div className="card mb-5"><div className="cb" style={{ padding: 0 }}><table className="tbl"><thead><tr><th>Department</th><th style={num}>Hours needed a year</th><th style={num}>Hours available a year</th><th style={num}>Full time</th><th style={num}>Used</th></tr></thead><tbody>
              {depts.map((d) => { const t = totals(Te.filter((x) => x.department === d), Se.filter((x) => x.department === d)); return (
                <tr key={d}><td><a href={`#${e}-${rank(d)}`}><b>{d}</b></a></td><td style={num}>{h(t.needed)}</td><td style={num}>{h(t.available)}</td><td style={num}>{h(t.fte)}</td><td style={num}><span className={"pill " + (t.tone ?? "")}>{t.used === null ? "—" : `${Math.round(t.used)} %`}</span></td></tr>); })}
            </tbody></table></div></div>}

            {depts.map((d) => {
              const T = Te.filter((x) => x.department === d), S = Se.filter((x) => x.department === d), R = Re.filter((x) => x.department === d); const tot = totals(T, S);
              const blocks = [...new Set(T.map((x) => x.block))]; const themesAll = [...new Set(T.map((x) => x.theme))];
              const empty = !T.length && !S.length;
              const deptField = (cur: string) => (<div className="grid grid-cols-2 gap-2">
                <label><span className="mini">Department</span><select name="department" className="inp" defaultValue={cur}>{known.map((k) => <option key={k}>{k}</option>)}</select></label>
                <label><span className="mini">or a new department</span><input name="department_new" className="inp" /></label></div>);
              const taskForm = (x?: MpTask) => (
                <form action={saveTask} className="grid gap-2 mt-2" style={{ minWidth: 420 }}><input type="hidden" name="entity" value={e} />{x && <input type="hidden" name="id" value={x.id} />}
                  <label><span className="mini">Task</span><input name="task" className="inp" defaultValue={x?.task ?? ""} required /></label>
                  <div className="grid grid-cols-2 gap-2">
                    <label><span className="mini">Block</span><select name="block" className="inp" defaultValue={x?.block ?? blocks[0] ?? ""}>{blocks.map((b) => <option key={b}>{b}</option>)}</select></label>
                    <label><span className="mini">or a new block</span><input name="block_new" className="inp" /></label>
                    <label><span className="mini">Theme</span><select name="theme" className="inp" defaultValue={x?.theme ?? themesAll[0] ?? ""}>{themesAll.map((t) => <option key={t}>{t}</option>)}</select></label>
                    <label><span className="mini">or a new theme</span><input name="theme_new" className="inp" /></label>
                    <label><span className="mini">Hours</span><input name="hours" className="inp" inputMode="decimal" defaultValue={x ? String(x.hours) : ""} required /></label>
                    <label><span className="mini">Counted</span><select name="basis" className="inp" defaultValue={x?.basis ?? "weekly"}>{Object.entries(BASIS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                  </div>
                  {deptField(d)}
                  <label><span className="mini">Note</span><input name="note" className="inp" defaultValue={x?.note ?? ""} /></label>
                  <div className="flex justify-between items-center">{x ? <button formAction={removeTask} formNoValidate className="btn sm">Remove this task</button> : <span />}<button className="btn primary">{x ? "Save" : "Add the task"}</button></div>
                </form>);
              const staffForm = (x?: MpStaff) => (
                <form action={saveStaff} className="grid gap-2 mt-2" style={{ minWidth: 380 }}><input type="hidden" name="entity" value={e} />{x && <input type="hidden" name="id" value={x.id} />}
                  <label><span className="mini">Position</span><input name="title" className="inp" defaultValue={x?.title ?? ""} required /></label>
                  <div className="grid grid-cols-2 gap-2">
                    <label><span className="mini">Share of a full time (1 = full time)</span><input name="fte" className="inp" inputMode="decimal" defaultValue={x ? String(x.fte) : ""} required /></label>
                    <label><span className="mini">Hours a week (blank = share × 40)</span><input name="weekly_hours" className="inp" inputMode="decimal" defaultValue={x ? String(x.weekly_hours) : ""} /></label>
                  </div>
                  {deptField(d)}
                  <label><span className="mini">Note</span><input name="note" className="inp" defaultValue={x?.note ?? ""} /></label>
                  <div className="flex justify-between items-center">{x ? <button formAction={removeStaff} formNoValidate className="btn sm">Remove this position</button> : <span />}<button className="btn primary">{x ? "Save" : "Add the position"}</button></div>
                </form>);
              return (
                <div key={d} id={`${e}-${rank(d)}`} className="mb-6">
                  <h3 className="text-[17px] font-bold mb-3">{d} {tot.used !== null && <span className={"pill " + (tot.tone ?? "")} style={{ marginLeft: 6 }}>{Math.round(tot.used)} % used</span>}</h3>
                  {empty ? <div className="card cb mb-4"><b>No manpower plan in S.A.M. yet for {ENT[e]?.name ?? e}.</b><div className="mini mt-1">{desk ? "Add the positions of the department, then its tasks; the totals follow." : "Compliance has not entered it yet."}</div></div> :
                    <div className="grid grid-cols-4 gap-4 mb-4">
                      <Metric label="Hours needed a year" value={h(tot.needed)} hint={`${T.length} tasks`} />
                      <Metric label="Hours available a year" value={h(tot.available)} hint={`${S.length} position${S.length === 1 ? "" : "s"}`} />
                      <Metric label="Department used" value={tot.used === null ? "—" : `${Math.round(tot.used)} %`} tone={tot.tone} hint={usedHint(tot)} />
                      <Metric label="Full-time equivalents" value={h(tot.fte)} hint={tot.needed ? `${h(tot.needed / (40 * WEEKS_AVAILABLE))} needed` : undefined} />
                    </div>}

                  <div className="card mb-4">
                    <div className="ch"><b>People of the department</b>{desk && <details className="inlineedit" style={{ position: "relative" }}><summary className="btn sm">+ Position</summary><div className="card cb" style={{ position: "absolute", right: 0, top: 32, zIndex: 5 }}>{staffForm()}</div></details>}</div>
                    <div className="cb" style={{ padding: 0 }}>{S.length ? <table className="tbl"><thead><tr><th>Position</th><th style={num}>Full time</th><th style={num}>Hours a week</th><th style={num}>Hours a year</th><th>Note</th></tr></thead><tbody>
                      {S.map((x) => <tr key={x.id}><td>{desk ? <details><summary style={{ cursor: "pointer" }}>{x.title}</summary>{staffForm(x)}</details> : x.title}</td><td style={num}>{h(x.fte)}</td><td style={num}>{h(x.weekly_hours)}</td><td style={num}>{h(availableYear(x))}</td><td className="mini">{x.note ?? ""}</td></tr>)}
                      <tr><td><b>Total</b></td><td style={num}><b>{h(tot.fte)}</b></td><td style={num}><b>{h(S.reduce((n, x) => n + Number(x.weekly_hours), 0))}</b></td><td style={num}><b>{h(tot.available)}</b></td><td /></tr>
                    </tbody></table> : <div className="cb mini">No position entered.</div>}</div>
                  </div>

                  <div className="card mb-4">
                    <div className="ch"><b>Tasks and hours</b>{desk && <details className="inlineedit" style={{ position: "relative" }}><summary className="btn sm">+ Task</summary><div className="card cb" style={{ position: "absolute", right: 0, top: 32, zIndex: 5 }}>{taskForm()}</div></details>}</div>
                    <div className="cb" style={{ padding: 0 }}>{T.length ? <table className="tbl"><thead><tr><th>Task</th><th style={num}>Per week</th><th style={num}>Per month</th><th style={num}>Per year</th></tr></thead><tbody>
                      {blocks.map((b) => { const B = T.filter((x) => x.block === b); const themes = [...new Set(B.map((x) => x.theme))]; return [
                        <tr key={b} style={{ background: "var(--field)" }}><td><b>{b}</b></td><td /><td /><td style={num}><b>{h(B.reduce((n, x) => n + yearly(x), 0))}</b></td></tr>,
                        ...themes.flatMap((th) => { const H = B.filter((x) => x.theme === th); return [
                          <tr key={b + th}><td style={{ paddingLeft: 20 }}><span className="eyebrow">{th}</span></td><td /><td /><td style={num} className="mini">{h(H.reduce((n, x) => n + yearly(x), 0))}</td></tr>,
                          ...H.map((x) => <tr key={x.id}><td style={{ paddingLeft: 36 }}>{desk ? <details><summary style={{ cursor: "pointer" }}>{x.task}</summary>{taskForm(x)}</details> : x.task}{x.note && <div className="mini">{x.note}</div>}</td>
                            <td style={num}>{x.basis === "weekly" ? h(x.hours) : ""}</td><td style={num}>{h(monthlyOf(x))}</td><td style={num}>{h(yearly(x))}</td></tr>)]; })]; })}
                      <tr><td><b>Total needed</b></td><td /><td /><td style={num}><b>{h(tot.needed)}</b></td></tr>
                    </tbody></table> : <div className="cb mini">No task entered.</div>}</div>
                  </div>

                  <div className="card">
                    <div className="ch"><b>Reviews of the plan</b>{desk && !empty && <details className="inlineedit" style={{ position: "relative" }}><summary className="btn sm">Record a review</summary>
                      <form action={recordReview} className="card cb grid gap-2" style={{ position: "absolute", right: 0, top: 32, width: 420, zIndex: 5 }}><input type="hidden" name="entity" value={e} /><input type="hidden" name="department" value={d} />
                        <label><span className="mini">What was reviewed or changed</span><textarea name="reason" className="inp" rows={2} required /></label>
                        <div className="grid grid-cols-2 gap-2"><label><span className="mini">Date</span><input type="date" name="reviewed_on" className="inp" /></label><label><span className="mini">Edition / revision, if one is kept</span><input name="label" className="inp" /></label></div>
                        <div className="flex justify-between items-center"><span className="mini">The figures of today are kept with it.</span><button className="btn primary">Record</button></div></form></details>}</div>
                    <div className="cb" style={{ padding: 0 }}>{R.length ? <table className="tbl"><thead><tr><th>Date</th><th>Ed. / Rev.</th><th>What</th><th style={num}>Needed</th><th style={num}>Available</th><th style={num}>Used</th><th>By</th></tr></thead><tbody>
                      {R.map((x) => <tr key={x.id}><td style={{ whiteSpace: "nowrap" }}>{fr(x.reviewed_on)}</td><td>{x.label ?? ""}</td><td>{x.reason}</td><td style={num}>{h(x.needed_hours)}</td><td style={num}>{h(x.available_hours)}</td><td style={num}>{x.needed_hours != null && x.available_hours ? `${Math.round((Number(x.needed_hours) * 100) / Number(x.available_hours))} %` : ""}</td><td className="mini">{x.by_name ?? ""}</td></tr>)}
                    </tbody></table> : <div className="cb mini">No review recorded yet.</div>}</div>
                  </div>
                </div>);
            })}
          </section>);
      })}
    </>
  );
}
