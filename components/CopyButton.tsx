"use client";
import { useState } from "react";
/** Copies a text to the clipboard (the brief for Claude). */
export default function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="btn sm primary" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 2000); } catch { /* the text stays selectable */ } }}>{ok ? "Copied" : label}</button>;
}
