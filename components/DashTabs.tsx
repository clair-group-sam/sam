import Link from "next/link";

/* 09/12 · Management › Dashboard (Guillaume: « merge les deux »): Today — the day-to-day state for the CMM / SM (ex-Compliance & Safety);
 * Since the last board — the management review the CODIR / SRB looks at (ex-CODIR / SRB). */
const TABS: [string, string, string][] = [["cs", "Today", "/dash/cs"], ["codir", "Since the last board", "/dash/codir"]];
export function DashTabs({ on }: { on: "cs" | "codir" }) {
  return <nav className="survtabs mb-4" aria-label="Dashboard">{TABS.map(([k, l, h]) => <Link key={k} href={h} className={k === on ? "on" : ""} aria-current={k === on ? "page" : undefined}>{l}</Link>)}</nav>;
}
