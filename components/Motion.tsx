"use client";
import { useEffect } from "react";

/* 16/12 (Guillaume) · small motions shared by every page, mounted once by the Shell. The pages stay server components:
 * this only reads the page and sets CSS variables / data attributes that globals.css animates (never a class: React owns them).
 *  1. Glide: the mark of the current tab (.tabs, .survtabs) or chip (.chips) slides to the one just chosen, and leaves at the click,
 *     before the server answers, like the menu pill.
 *  2. Origin-aware « ⋯ » menus (details.more): the panel grows from its button, opens upwards when there is no room below,
 *     stays inside the page, closes on a click outside or Escape (focus back on the button).
 *  3. Switches (input.sw): marked once used, so the squash plays on a change and not when the page loads. */

const ROWS = ".tabs,.survtabs,.chips";
const ITEM = ".tab,.survtabs>a,.chips>.ent";
const ON = ".tab.on,.survtabs>a.on,.chips>.ent.on";
type Pending = { to: HTMLElement; from: HTMLElement | null; at: number };
const pending = new WeakMap<HTMLElement, Pending>();

function placeRow(row: HTMLElement) {
  if (row.closest(".topbar")) return; // the entity switch has its own motion
  const on = row.querySelector<HTMLElement>(ON);
  const p = pending.get(row);
  let target = on;
  if (p) {
    // the clicked tab keeps the mark until the page answers (the current tab changes) or five seconds pass
    if (p.to.isConnected && on === p.from && Date.now() - p.at < 5000) target = p.to; else pending.delete(row);
  }
  if (!target) { row.removeAttribute("data-gl"); return; }
  const line = !row.matches(".chips");
  const s = row.style;
  s.setProperty("--gx", target.offsetLeft + "px");
  s.setProperty("--gw", target.offsetWidth + "px");
  s.setProperty("--gy", (line ? target.offsetTop + target.offsetHeight - 2 : target.offsetTop) + "px");
  s.setProperty("--gh", (line ? 2 : target.offsetHeight) + "px");
  if (!row.hasAttribute("data-gl")) {
    // first time on this row: put the mark in place without a slide, then let the next moves animate
    row.setAttribute("data-gl", "0"); void row.offsetWidth;
    requestAnimationFrame(() => { if (row.getAttribute("data-gl") === "0") row.setAttribute("data-gl", "1"); });
  }
}

function placeMenu(d: HTMLDetailsElement) {
  const sum = d.querySelector<HTMLElement>(":scope > summary"), p = d.querySelector<HTMLElement>(":scope > .morepanel");
  if (!sum || !p) return;
  p.style.top = p.style.bottom = p.style.right = p.style.transformOrigin = "";
  const main = document.getElementById("main")?.getBoundingClientRect();
  const top = Math.max(main?.top ?? 0, 0), bottom = Math.min(main?.bottom ?? window.innerHeight, window.innerHeight), left = Math.max(main?.left ?? 0, 0);
  const sr = sum.getBoundingClientRect(); let r = p.getBoundingClientRect();
  const k = p.offsetWidth ? r.width / p.offsetWidth || 1 : 1; // « Larger text » zooms the page: rectangles are zoomed, styles are not
  const below = bottom - sr.bottom, above = sr.top - top;
  const up = r.height + 12 > below && above > below;
  if (up) { p.style.top = "auto"; p.style.bottom = "calc(100% + 4px)"; }
  if (r.left < left + 8) p.style.right = -((left + 8 - r.left) / k) + "px";
  r = p.getBoundingClientRect();
  const ox = Math.max(8, Math.min((sr.left + sr.width / 2 - r.left) / k, p.offsetWidth - 8));
  p.style.transformOrigin = `${ox}px ${up ? "100%" : "0"}`;
}

export default function Motion() {
  useEffect(() => {
    let raf = 0;
    const scan = () => { raf = 0; document.querySelectorAll<HTMLElement>(ROWS).forEach(placeRow); };
    const ask = () => { if (!raf) raf = requestAnimationFrame(scan); };
    scan();
    // a navigation re-renders the row (another tab is « on », or the row is new): follow it
    const mo = new MutationObserver(ask);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", ask);
    document.fonts?.ready.then(ask).catch(() => {});

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const item = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(ITEM);
      const row = item?.closest<HTMLElement>(ROWS);
      if (!item || !row || !row.hasAttribute("data-gl") || !(item instanceof HTMLAnchorElement) || item.target === "_blank") return;
      pending.set(row, { to: item, from: row.querySelector<HTMLElement>(ON), at: Date.now() });
      placeRow(row);
    };
    document.addEventListener("click", onClick);

    // « ⋯ » menus. toggle does not bubble: listen in the capture phase. The panel of a <Lazy> arrives one render after the toggle.
    const onToggle = (e: Event) => {
      const d = e.target as HTMLElement;
      if (!(d instanceof HTMLDetailsElement) || !d.matches("details.more") || !d.open) return;
      placeMenu(d); requestAnimationFrame(() => { placeMenu(d); requestAnimationFrame(() => placeMenu(d)); });
    };
    document.addEventListener("toggle", onToggle, true);
    const closeAll = (except?: Element | null) => {
      let closed: HTMLDetailsElement | null = null;
      document.querySelectorAll<HTMLDetailsElement>("details.more[open]").forEach((d) => { if (!except || !d.contains(except)) { d.open = false; closed = d; } });
      return closed as HTMLDetailsElement | null;
    };
    const onDown = (e: PointerEvent) => { closeAll(e.target as Element); };
    document.addEventListener("pointerdown", onDown, true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const inside = (document.activeElement as HTMLElement | null)?.closest<HTMLDetailsElement>("details.more[open]");
      const d = closeAll();
      (inside ?? d)?.querySelector<HTMLElement>(":scope > summary")?.focus();
    };
    document.addEventListener("keydown", onKey);

    // switches: the squash only after a real change
    const onChange = (e: Event) => { const t = e.target as HTMLElement; if (t instanceof HTMLInputElement && t.matches("input.sw")) t.dataset.sq = "1"; };
    document.addEventListener("change", onChange, true);

    return () => {
      mo.disconnect(); if (raf) cancelAnimationFrame(raf); window.removeEventListener("resize", ask);
      document.removeEventListener("click", onClick); document.removeEventListener("toggle", onToggle, true);
      document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("keydown", onKey); document.removeEventListener("change", onChange, true);
    };
  }, []);
  return null;
}
