"use client";
import { useState } from "react";
/* 16/12 (Guillaume) · a fold whose content is put in the page only when it is opened: the forms of each task (edit, attach, not
 * needed, delete) no longer sit hidden in the page by the thousand. */
export default function Lazy({ summary, title, className, children, open: start = false }: { summary: React.ReactNode; title?: string; className?: string; children: React.ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start);
  return <details className={className} open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary title={title}>{summary}</summary>{open && children}</details>;
}
