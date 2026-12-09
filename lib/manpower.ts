/* MAN-01 · Manpower plan (replaces the form ENR-CM-12). The arithmetic is the one of the form: a task counted per week is worth 48
 * weeks a year (4 weeks a month, 12 months), per month 12, per year 1; a person is available 44 working weeks a year. */
export const WEEKS_COUNTED = 48, MONTHS = 12, WEEKS_AVAILABLE = 44, FULL_TIME_WEEK = 40;
/** MAN-06 (09/12, Guillaume) · Part-IS is counted apart: the hours of the ISM cannot be spent on audits or on flight safety, so one
 *  rate for the whole would hide a department short of people behind another one with time to spare. */
export const MAIN_DEPARTMENT = "Compliance & Safety", IS_DEPARTMENT = "Part-IS"; export const DEPARTMENTS = [MAIN_DEPARTMENT, IS_DEPARTMENT];
export type Basis = "weekly" | "monthly" | "yearly";
export const BASIS: Record<Basis, string> = { weekly: "per week", monthly: "per month", yearly: "per year" };
export type MpTask = { id: string; entity: string; department: string; block: string; block_ord: number; theme: string; theme_ord: number; ord: number; task: string; basis: Basis; hours: number; note: string | null };
export type MpStaff = { id: string; entity: string; department: string; ord: number; title: string; fte: number; weekly_hours: number; note: string | null };
export type MpReview = { id: string; entity: string; department: string; label: string | null; reason: string; reviewed_on: string; needed_hours: number | null; available_hours: number | null; fte: number | null; by_name: string | null };
export const yearly = (t: Pick<MpTask, "basis" | "hours">) => Number(t.hours) * (t.basis === "weekly" ? WEEKS_COUNTED : t.basis === "monthly" ? MONTHS : 1);
export const monthlyOf = (t: Pick<MpTask, "basis" | "hours">) => (t.basis === "weekly" ? Number(t.hours) * 4 : t.basis === "monthly" ? Number(t.hours) : null);
export const availableYear = (s: Pick<MpStaff, "weekly_hours">) => Number(s.weekly_hours) * WEEKS_AVAILABLE;
export function totals(tasks: Pick<MpTask, "basis" | "hours">[], staff: Pick<MpStaff, "weekly_hours" | "fte">[]) {
  const needed = tasks.reduce((n, t) => n + yearly(t), 0); const available = staff.reduce((n, s) => n + availableYear(s), 0); const fte = staff.reduce((n, s) => n + Number(s.fte), 0);
  const used = available ? (needed * 100) / available : null;
  // above 85 %: little room left for the unplanned (an authority audit, an investigation); above 100 %: the department cannot do what is asked of it
  const tone: "red" | "amber" | "green" | undefined = used === null ? undefined : used > 100 ? "red" : used > 85 ? "amber" : "green";
  return { needed, available, fte, used, tone };
}
/** Hours as read: 4 434, 0.5, 12 */
export const h = (n: number | null | undefined) => { if (n === null || n === undefined) return ""; const v = Math.round(Number(n) * 10) / 10; const [i, d] = String(v).split("."); return i.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f") + (d ? "." + d : ""); };
