import Link from "next/link";

/* 09/12 · Safety in four entries (Guillaume): Overview, Occurrences, Risks, Actions. Occurrences and Risks are one menu entry each, with tabs
 * — the same pattern as Compliance › Surveillance plan. Committees moved to Management, Safety promotion to Communication & promotion. */
const OCC: [string, string, string][] = [["reports", "Reports", "/safe/reports"], ["mine", "My reports", "/safe/mine"], ["inv", "Investigations", "/safe/inv"], ["mor", "MOR / ECCAIRS", "/safe/mor"], ["investigators", "Investigators", "/safe/investigators"]];
const RISK: [string, string, string][] = [["risk", "Hazard log", "/safe/risk"], ["ra", "Risk assessments", "/safe/ra"], ["moc", "Management of change", "/safe/moc"]];
export function SafeTabs({ on, counts }: { on: string; counts?: Partial<Record<string, number | string>> }) {
  const tabs = OCC.some(([k]) => k === on) ? OCC : RISK;
  return <div className="flex items-center justify-between mb-4" style={{ flexWrap: "wrap", gap: 8 }}>
    <nav className="survtabs" style={{ marginBottom: 0 }} aria-label={tabs === OCC ? "Occurrences" : "Risks"}>{tabs.map(([k, l, h]) => <Link key={k} href={h} className={k === on ? "on" : ""} aria-current={k === on ? "page" : undefined}>{l}{counts?.[k] !== undefined && <span className="mini"> {counts[k]}</span>}</Link>)}</nav>
    {tabs === OCC && !["new", "reports", "mine"].includes(on) && <Link className="btn primary" href="/safe/new">+ New report</Link>}
  </div>;
}
