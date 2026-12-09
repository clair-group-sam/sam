import Link from "next/link";

/* 09/12 · Promotion › Messages (Guillaume: one entry, a switch inside): information messages to the staff, or safety promotion
 * (bulletins, notices, surveys — SMS safety promotion, readings and answers kept as evidence). Same sending and read tracking. */
export function MsgToggle({ on }: { on: "info" | "safety" }) {
  return <nav className="survtabs mb-4" aria-label="Messages">
    <Link href="/comm/camp" className={on === "info" ? "on" : ""} aria-current={on === "info" ? "page" : undefined}>Information</Link>
    <Link href="/comm/promo" className={on === "safety" ? "on" : ""} aria-current={on === "safety" ? "page" : undefined}>Safety promotion</Link>
  </nav>;
}
