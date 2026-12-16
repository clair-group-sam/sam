/* 16/12/2026 (Guillaume, T7-AVG) · « Authorities – Forms & Exchanges »: one block per authority of a project, its forms grouped by
 * theme and its exchanges (the Ask tasks addressed to it, and the exchanges recorded by hand). Pure functions: tested in tests/.
 * Same data as the tasks and applications: nothing is copied, nothing changes status here. */
import { plateOf } from "./app-plate.ts";

export const THEMES = ["Registry & owner", "Airworthiness", "Operations", "Licences", "Other"] as const;
export type Theme = (typeof THEMES)[number];
const has = (t: string, re: RegExp) => re.test(t);
/** The theme of a form, from its form numbers and its title; set by hand on the application when S.A.M. reads it wrong. */
export function themeOf(a: { title: string; theme?: string | null }): Theme {
  if (a.theme && (THEMES as readonly string[]).includes(a.theme)) return a.theme as Theme;
  const t = a.title; const codes = plateOf(t, "").plate.toUpperCase();
  if (has(codes, /\bSM (113|01A?|27|11|121|124A?)\b/) || has(t, /\b(registration|register|owner|UBO|domicil)/i)) return "Registry & owner";
  if (has(codes, /\bSM (15|16)\b/) || has(t, /\blicen[cs]e/i)) return "Licences";
  if (has(codes, /\bSM (02|09|10|12|13|14|28A?|45|64A?|76A|100)\b|\bCAME\b/) || has(t, /\b(airworthiness|CofA|C of A|maintenance|CAM[EO]|tech(nical)? log|ELT|radio|AMP)\b/i)) return "Airworthiness";
  if (has(codes, /\bSM (03|04|05|06|07|21|29|30|138)\b|\b(CAD|SPA)\b/) || has(t, /\b(MEL|operation|OM\b|EFB|PBCS|LVTO|LVO|CPDLC|NCC|airspace|all weather|specific approval)/i)) return "Operations";
  return "Other";
}
/** The subject a form deals with, to find the same subject with another authority (« Also with »). */
const TOPICS: [string, RegExp][] = [["MEL", /\bSM 03\b|\bMEL\b|minimum equipment/i], ["PBCS", /\bSM 138\b|\bPBCS\b/i], ["EFB", /\bSM 06\b|\bEFB\b|electronic flight bag/i],
  ["LVO", /\bSM 05\b|\bLVTO\b|\bLVO\b|all weather/i], ["CPDLC", /\bSM 30\b|\bCPDLC\b/i], ["OM", /\bSM 21\b|operations? manual/i], ["AMP", /\bSM 13\b|maintenance programme/i]];
export function topicsOf(title: string): string[] { return TOPICS.filter(([, re]) => re.test(title)).map(([k]) => k); }
/** For each form, the forms of the same subject with another authority. */
export function twinsOf<T extends { id: string; title: string }>(forms: { f: T; authority: string }[]): Map<string, { id: string; authority: string }[]> {
  const out = new Map<string, { id: string; authority: string }[]>();
  for (const a of forms) { const ta = topicsOf(a.f.title); if (!ta.length) continue;
    const tw = forms.filter((b) => b.authority !== a.authority && topicsOf(b.f.title).some((x) => ta.includes(x))).map((b) => ({ id: b.f.id, authority: b.authority }));
    if (tw.length) out.set(a.f.id, tw); }
  return out;
}
export const STEPS = ["To prepare", "Preparing", "Filed", "With the authority", "Granted"] as const;
export type Step = (typeof STEPS)[number] | "Not needed";
/** Where a form stands, from its application, its CAA file and its filing task. */
export function stepOf(a: { status: string; sent_at?: string | null }, file: { stage: string; submitted_at?: string | null } | null | undefined, filing: { status: string } | null | undefined): Step {
  if (a.status === "not_needed") return "Not needed";
  if (a.status === "done" || (file && ["approved", "published", "closed"].includes(file.stage))) return "Granted";
  if (file && ["remarks", "under_review", "review", "inspection"].includes(file.stage)) return "With the authority";
  if (a.sent_at || file?.submitted_at || file?.stage === "submitted") return "Filed";
  if (file || (filing && filing.status !== "todo" && filing.status !== "not_needed")) return "Preparing";
  return "To prepare";
}
/** The authorities an exchange (an Ask task) is addressed to, read from its title: « Ask SMAR and TM-CAD … » gives both. */
export function exchangeAuthorities(title: string, detail?: string | null): string[] {
  const t = `${title} ${detail ?? ""}`; const out: string[] = [];
  if (/\bSMAR\b|San Marino/i.test(t)) out.push("SMAR");
  if (/\bTM-?CAD\b|Transport Malta/i.test(t)) out.push("TM-CAD");
  // 17/12 · EASA, DSAC, OSAC only when the question is put to them (« Compare EASA and TC MMEL » is not an exchange with EASA)
  for (const x of ["DSAC", "OSAC", "EASA"]) if (new RegExp(String.raw`\b(ask|to|from|with)\s+(the\s+)?${x}\b`, "i").test(title)) out.push(x);
  return out;
}
export type ExStatus = "To ask" | "Asked" | "Answered";
/** 16/12 · a task done is answered, even when the answer was written in its note (T7AVG-043, before « Done, with this answer »). */
export function exchangeStatus(t: { status: string; answer?: string | null }): ExStatus { return t.answer || t.status === "done" || t.status === "not_needed" ? "Answered" : t.status === "todo" ? "To ask" : "Asked"; }
/** The authorities of a project, in the order set for it, then in the order they appear (first form to send first). */
export function orderAuthorities(present: string[], saved: string[] | null | undefined): string[] {
  const s = (saved ?? []).filter((x) => present.includes(x)); return [...s, ...present.filter((x) => !s.includes(x))];
}
export type Counters = { toPrepare: number; filed: number; granted: number; open: number; next: string | null };
export function countersOf(steps: { step: Step; due: string | null }[], exchanges: { status: ExStatus }[]): Counters {
  const live = steps.filter((x) => x.step !== "Not needed");
  return { toPrepare: live.filter((x) => x.step === "To prepare" || x.step === "Preparing").length, filed: live.filter((x) => x.step === "Filed" || x.step === "With the authority").length,
    granted: live.filter((x) => x.step === "Granted").length, open: exchanges.filter((x) => x.status !== "Answered").length,
    next: live.filter((x) => x.step === "To prepare" || x.step === "Preparing").map((x) => x.due).filter((x): x is string => !!x).sort()[0] ?? null };
}
/** The CSV of one authority (Excel opens it): forms, steps, dates, then exchanges. */
export function authorityCsv(name: string, forms: { ref: string; plate: string; title: string; post: string; send: string; step: string; theme: string }[], ex: { date: string; subject: string; dir: string; who: string; status: string; answer: string }[]): string {
  const q = (x: string) => `"${String(x ?? "").replace(/"/g, '""')}"`; const L = (r: string[]) => r.map(q).join(";");
  return "﻿" + [L([name]), "", L(["Theme", "Ref", "Form(s)", "Title", "Post", "To send / sent", "Step"]), ...forms.map((f) => L([f.theme, f.ref, f.plate, f.title, f.post, f.send, f.step])), "",
    L(["Date", "Subject", "Way", "With", "Status", "Answer"]), ...ex.map((e) => L([e.date, e.subject, e.dir, e.who, e.status, e.answer]))].join("\r\n");
}
