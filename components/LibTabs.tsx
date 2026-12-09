import Link from "next/link";

/* 09/12 · Documents › Library (Guillaume): the manuals, the certificates & validities, and filing a document, in one entry with tabs. */
export function LibTabs({ on, drop = true }: { on: "lib" | "files" | "drop"; drop?: boolean }) {
  const T: [string, string, string][] = [["lib", "Manuals", "/docs/lib"], ["files", "Certificates & validities", "/docs/files"], ...(drop ? [["drop", "Drop a document", "/docs/drop"] as [string, string, string]] : [])];
  return <div className="flex items-center justify-between mb-4" style={{ flexWrap: "wrap", gap: 8 }}>
    <nav className="survtabs" style={{ marginBottom: 0 }} aria-label="Library">{T.map(([k, l, h]) => <Link key={k} href={h} className={k === on ? "on" : ""} aria-current={k === on ? "page" : undefined}>{l}</Link>)}</nav>
    {drop && on !== "drop" && <Link className="btn primary" href="/docs/drop">+ Drop a document</Link>}
  </div>;
}
