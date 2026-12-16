"use client";
import { useState } from "react";
/* A submit button that asks before it acts (a deletion). 16/12 (Guillaume) · asked in the page, not with the browser's window:
 * the first click shows the question and « Yes » / « Cancel »; only « Yes » sends the form. */
export default function ConfirmButton({ formAction, message, className, style, title, children, yes = "Yes" }: { formAction: (fd: FormData) => void | Promise<void>; message: string; className?: string; style?: React.CSSProperties; title?: string; children: React.ReactNode; yes?: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button type="button" className={className} style={style} title={title} onClick={() => setAsk(true)}>{children}</button>;
  return (
    <span className="cfm" role="alertdialog" aria-label={message}>
      <span className="cfm-q">{message}</span>
      <span className="cfm-b"><button type="submit" formAction={formAction} className="btn sm danger" autoFocus>{yes}</button><button type="button" className="btn sm" onClick={() => setAsk(false)}>Cancel</button></span>
    </span>
  );
}
