import Link from "next/link";

/** Safety › Risks (09/12, one menu entry): the hazard log (lasting hazards, current rating), the dated studies that feed it (one-off RA, MOC),
 *  the hazards still to match with the log, the templates. Same tab bar as Occurrences and the Surveillance plan. */
export function RiskTabs({ on, toMatch }: { on: "log" | "moc" | "ra" | "match" | "tpl" | "is"; toMatch?: number }) {
  const tabs: [typeof on, string, string][] = [["log", "/safe/risk", "Hazard log"], ["ra", "/safe/ra", "Risk assessments"], ["moc", "/safe/moc", "Management of change"], ["is", "/safe/isrisk", "IS risks (Part-IS)"], ["match", "/safe/risk/match", `To match with the log${toMatch ? `, ${toMatch}` : ""}`], ["tpl", "/safe/risk/templates", "Templates"]];
  return <nav className="survtabs mb-4" aria-label="Risks">{tabs.map(([k, href, l]) => <Link key={k} href={href} className={on === k ? "on" : ""} aria-current={on === k ? "page" : undefined}>{l}</Link>)}</nav>;
}
