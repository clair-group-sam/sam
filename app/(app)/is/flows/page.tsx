import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PageHeader } from "@/components/Page";
import Register, { RegisterAdd } from "@/components/Register";

type Flow = { id: string; entity: string; from_system: string; to_system: string; data: string | null; contract_ref: string | null; is_clause: boolean | null; criticality: string | null };

/* 09/12 (Guillaume) · above the register, the contracts at a glance: ① a contract with its Part-IS clause, ② a contract without the clause,
 * ③ no contract at all — ② and ③ listed in a folding section « Contracts to be provided ». */
export default async function Page({ searchParams }: { searchParams: Promise<{ open?: string; new?: string }> }) {
  const s = await getSession(); if (!s) redirect("/login");
  const sp = await searchParams;
  const scope = s.entity === "ALL" ? s.entities : [s.entity];
  const { data } = await supabaseAdmin().from("is_flows").select("id,entity,from_system,to_system,data,contract_ref,is_clause,criticality").in("entity", scope).limit(1000);
  const F = (data ?? []) as Flow[];
  const ok = F.filter((f) => f.contract_ref?.trim() && f.is_clause), noClause = F.filter((f) => f.contract_ref?.trim() && !f.is_clause), none = F.filter((f) => !f.contract_ref?.trim());
  const Line = ({ f, tone, what }: { f: Flow; tone: string; what: string }) => <tr><td><span className={"pill " + tone} style={{ whiteSpace: "nowrap" }}>{what}</span></td>
    <td><Link href={`/is/flows?open=${f.id}#edit`}><b>{f.from_system} → {f.to_system}</b></Link>{f.data && <div className="mini">{f.data}</div>}</td><td className="mono mini">{f.contract_ref ?? "—"}</td><td className="mini">{f.criticality ?? ""}</td>{scope.length > 1 && <td className="mini">{f.entity}</td>}</tr>;
  return (
    <>
      <PageHeader eyebrow="Part-IS, Interfaces & contracts" title="Interfaces & contracts" sub="Data exchanged between systems and with external parties, how, under which contract, and whether the contract carries a Part-IS clause." right={await RegisterAdd({ reg: "is_flows", s })} />
      <div className="grid grid-cols-3 gap-4 mb-4">
        {([["green", "Contract with its Part-IS clause", ok.length], ["amber", "Contract without the Part-IS clause", noClause.length], ["red", "No contract", none.length]] as [string, string, number][]).map(([t, l, n]) =>
          <div key={l} className="card cb"><div className="mini">{l}</div><div style={{ fontSize: 26, fontWeight: 700 }} className={n && t !== "green" ? (t === "red" ? "late" : "") : ""}>{n}</div></div>)}
      </div>
      {noClause.length + none.length > 0 && <details className="card mb-4" open><summary className="ch" style={{ cursor: "pointer" }}><span className="eyebrow">Contracts to be provided</span><span className="mini">{none.length} without a contract, {noClause.length} without the Part-IS clause</span></summary>
        <div className="cb" style={{ padding: 0 }}><table className="tbl"><thead><tr><th style={{ width: 170 }}>To do</th><th>Interface</th><th>Contract</th><th>Criticality</th>{scope.length > 1 && <th>Entity</th>}</tr></thead>
          <tbody>{none.map((f) => <Line key={f.id} f={f} tone="red" what="contract to provide" />)}{noClause.map((f) => <Line key={f.id} f={f} tone="amber" what="Part-IS clause to add" />)}</tbody></table></div></details>}
      <Register reg="is_flows" s={s} open={sp.open} adding={sp.new === "1"} empty="No interface recorded yet." />
    </>
  );
}
