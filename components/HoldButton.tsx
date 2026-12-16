"use client";
import { useEffect, useRef, useState } from "react";

/* 16/12 (Guillaume) · hold to confirm, for the few actions nothing brings back (delete a project, delete an authority file,
 * abandon a draft). The form is sent only when the button has been held until it is full (mouse, finger, or Space / Enter kept down);
 * letting go earlier does nothing. The label says so (« Hold to … »). A click that comes with no press at all (a screen reader
 * activating the button) gets the written question of ConfirmButton instead, so nobody is locked out by the gesture.
 * The fill is drawn with the Web Animations API: it is feedback, not decoration, and stays under « reduce motion ». */
export default function HoldButton({ formAction, children, done = "Working…", question, ms = 1200, tone = "red", title }: {
  formAction?: (fd: FormData) => void | Promise<void>; children: React.ReactNode; done?: string; question?: string; ms?: number; tone?: "red" | "navy"; title?: string;
}) {
  const btn = useRef<HTMLButtonElement | null>(null), fill = useRef<HTMLSpanElement | null>(null);
  const anim = useRef<Animation | null>(null), timer = useRef(0), reset = useRef(0);
  const held = useRef(false), fired = useRef(false), lastPress = useRef(0);
  const [state, setState] = useState<"idle" | "holding" | "early" | "sent" | "ask">("idle");
  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(reset.current); anim.current?.cancel(); }, []);

  const start = () => {
    if (held.current || fired.current) return;
    held.current = true; lastPress.current = Date.now(); setState("holding");
    anim.current?.cancel();
    anim.current = fill.current?.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: ms, fill: "forwards" }) ?? null;
    timer.current = window.setTimeout(() => {
      held.current = false; fired.current = true;
      btn.current?.form?.requestSubmit(btn.current);
      setState("sent");
      // the action normally leaves the page; if it comes back with an error, the button is usable again
      reset.current = window.setTimeout(() => { fired.current = false; anim.current?.cancel(); setState("idle"); }, 8000);
    }, ms);
  };
  const cancel = () => {
    if (!held.current) return;
    held.current = false; lastPress.current = Date.now(); window.clearTimeout(timer.current);
    const a = anim.current; if (a) { a.playbackRate = -6; a.play(); }
    setState("early");
  };

  if (state === "ask") return (
    <span className="cfm" role="alertdialog" aria-label={question ?? "Confirm"}>
      <span className="cfm-q">{question ?? "This cannot be undone. Go on?"}</span>
      <span className="cfm-b"><button type="submit" formAction={formAction} className="btn sm danger" autoFocus>Yes</button><button type="button" className="btn sm" onClick={() => setState("idle")}>Cancel</button></span>
    </span>
  );
  const label = state === "sent" ? done : children;
  return (
    <span className="holdwrap">
      <button ref={btn} type="submit" formAction={formAction} title={title} className={"hold " + tone + (state === "holding" ? " holding" : "")} aria-disabled={state === "sent" || undefined}
        onPointerDown={(e) => { if (e.button !== 0) return; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} start(); }}
        onPointerUp={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel} onBlur={cancel} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key !== " " && e.key !== "Enter") return; e.preventDefault(); if (!e.repeat) start(); }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); cancel(); } }}
        onClick={(e) => {
          // the form is sent by the hold (requestSubmit), never by the click itself
          e.preventDefault();
          if (!fired.current && !held.current && e.detail === 0 && Date.now() - lastPress.current > 600) setState("ask");
        }}>
        <span className="hold-l">{label}</span><span className="hold-fill" ref={fill} aria-hidden>{label}</span>
      </button>
      <span className="hold-hint" role="status">{state === "early" ? "Keep holding until the button is full." : ""}</span>
    </span>
  );
}
