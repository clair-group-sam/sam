import Link from "next/link";

/* 09/12 · Safety in four entries (Guillaume): Overview, Occurrences, Risks, Actions. Occurrences and Risks are one menu entry each, with tabs
 * — the same pattern as Compliance › Surveillance plan. Committees moved to Management, Safety promotion to Communication & promotion. */
const OCC: [string, string, string][] = [["reports", "Reports", "/safe/reports"], ["mine", "My reports", "/safe/mine"], ["inv", "Investigations", "/safe/inv"], ["mor", "MOR / ECCAIRS", "/safe/mor"], ["investigators", "Investigators", "/safe/investigators"], ["isinc", "IS incidents (Part-IS)", "/safe/isinc"]];
export function SafeTabs({ on, counts }: { on: string; counts?: Partial<Record<string, number | string>> }) {
  const tabs = OCC; // Risks has its own bar (RiskTabs)
  return <div className="flex items-center justify-between mb-4" style={{ flexWrap: "wrap", gap: 8 }}>
    <nav className="survtabs" style={{ marginBottom: 0 }} aria-label="Occurrences">{tabs.map(([k, l, h]) => <Link key={k} href={h} className={k === on ? "on" : ""} aria-current={k === on ? "page" : undefined}>{l}{counts?.[k] !== undefined && <span className="mini"> {counts[k]}</span>}</Link>)}</nav>
    {!["new", "reports", "mine"].includes(on) && <Link className="btn primary" href="/safe/new">+ New report</Link>}
  </div>;
}
