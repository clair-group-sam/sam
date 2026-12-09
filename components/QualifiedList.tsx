import type { ReactNode } from "react";

/* COMP-05 / SAF (09/12, Guillaume) · a list of qualified people that reads at a glance: closed, a line says who, in which domain, in
 * which function, internal or external, and where the qualification stands; opened, it gives the rest. Used for the internal auditors
 * (Compliance) and the internal investigators (Safety), so that both read the same way. */
export type QRow = { key: string; name: ReactNode; domain: ReactNode; fn: ReactNode; side: ReactNode; status: ReactNode; body: ReactNode; open?: boolean; dim?: boolean; alert?: boolean };
export type QGroup = { label?: string; rows: QRow[] };

export default function QualifiedList({ who, groups, empty }: { who: string; groups: QGroup[]; empty: string }) {
  const n = groups.reduce((x, g) => x + g.rows.length, 0);
  if (!n) return <p className="p-4 mini">{empty}</p>;
  return (
    <div className="qlist" role="list">
      <div className="qhead" aria-hidden="true"><span>{who}</span><span>Domain</span><span>Function</span><span>Internal / External</span><span>Status</span><span /></div>
      {groups.filter((g) => g.rows.length).map((g, gi) => (
        <div key={g.label ?? gi}>
          {g.label && <div className="qgroup">{g.label}, {g.rows.length}</div>}
          {g.rows.map((r) => (
            <details key={r.key} className={"qrow" + (r.dim ? " dim" : "") + (r.alert ? " alert" : "")} open={r.open} role="listitem">
              <summary><span className="qn">{r.name}</span><span className="mini">{r.domain}</span><span className="mini">{r.fn}</span><span className="mini">{r.side}</span><span>{r.status}</span><span className="qchev" aria-hidden="true">▸</span></summary>
              <div className="qbody">{r.body}</div>
            </details>
          ))}
        </div>
      ))}
    </div>
  );
}
/** One "label: value" cell of an opened line. */
export function QField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="qfield"><div className="mini">{label}</div><div>{children}</div></div>;
}
