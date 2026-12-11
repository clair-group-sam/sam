"use client";
/* A submit button that asks before it acts (a deletion): the form is sent only on OK. */
export default function ConfirmButton({ formAction, message, className, style, title, children }: { formAction: (fd: FormData) => void | Promise<void>; message: string; className?: string; style?: React.CSSProperties; title?: string; children: React.ReactNode }) {
  return <button type="submit" formAction={formAction} className={className} style={style} title={title} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>{children}</button>;
}
