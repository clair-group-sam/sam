// S.A.M. Reader · one function per portal, injected in the portal's own tab. Each returns { account, lines, read, skipped } or
// { signIn: true }. Only GET requests to the portal's own pages; the page is never clicked.

async function readTmcad(opts = {}) {
  const since = opts && opts.since; // 09/12 · findings notified before the previous cycle are not read
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const iso = (s) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ""); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  const get = async (url) => { const r = await fetch(url, { credentials: "include" }); if (!r.ok) throw new Error(`${r.status} on ${url.split("?")[0]}`); return new DOMParser().parseFromString(await r.text(), "text/html"); };
  if (/login|signin|account\/log/i.test(location.pathname) || document.querySelector('input[type="password"]')) return { signIn: true };
  const regs = [...new Map([...document.querySelectorAll('a[href*="ApplicationForms.aspx"]')].map((a) => [(/RegistrySubsystemId=([0-9a-f-]+)/i.exec(a.getAttribute("href")) || [])[1], (a.getAttribute("title") || txt(a))])).entries()].filter((x) => x[0]);
  if (!regs.length) return { signIn: true };
  const CLOSED = /signed off|approved|closed|rejected|withdrawn|cancelled|completed|^published$/i;
  const lines = [], assessors = new Set(), skipped = []; let read = 0;
  const recent = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
  for (const [id, name] of regs) {
    let d; try { d = await get(`/Registry/ApplicationForms.aspx?RegistrySubsystemId=${id}&menusrc=menu`); } catch (e) { skipped.push(`${name}: ${e.message}`); continue; }
    const T = d.querySelector('table[id$="RegAppsDataTable"]'); if (!T) continue; read++;
    const registry = (d.title || name).replace(/^Regulatory Applications\s*-\s*/i, "");
    const head = [...T.rows[0].cells].map((c) => txt(c)); const col = (n) => head.findIndex((h) => h.toLowerCase() === n);
    const cNo = col("no"), cType = col("application type"), cOrg = col("applicant organisation"), cTitle = col("title"), cSub = col("submitted on"), cSt = col("status"), cAs = col("assessor"), cDue = col("due on");
    for (const r of [...T.rows].slice(1)) {
      if (r.classList.contains("groupHeader") || r.cells.length < head.length - 1) continue;
      const off = head.length - r.cells.length; // data rows have no cell under the first (selector) header
      const c = (i) => (i >= 0 && r.cells[i - off] ? txt(r.cells[i - off]) : ""); const a = r.querySelector('a[href*="RegAppApplication.aspx"]');
      if (c(cAs)) assessors.add(c(cAs));
      const status = c(cSt); if (!status) continue;
      // decided in the last 13 months: listed for information, so S.A.M. can say "Signed Off on the portal" on a file it still holds open
      if (CLOSED.test(status)) { const sub = iso(c(cSub)); if (sub && sub >= recent) lines.push({ entity: "ASJMT", kind: "info", number: c(cNo), title: c(cTitle) || c(cType), registry, status, submitted_on: sub }); continue; }
      const formId = a ? (/RegistryApplicationFormId=([0-9a-f-]+)/i.exec(a.getAttribute("href")) || [])[1] : null;
      // conflict-zone notifications and unsent drafts are listed, not followed
      lines.push({ entity: "ASJMT", kind: /conflict zone/i.test(registry) || /^draft$/i.test(status) ? "info" : "file", number: c(cNo), title: c(cTitle) || c(cType), type_hint: c(cType), registry, organisation: c(cOrg), status, assessor: c(cAs) || null,
        submitted_on: iso(c(cSub)), due: iso(c(cDue)), url: formId ? `https://tmcad.totalaoc.com/Registry/RegAppApplication.aspx?RegistryApplicationFormId=${formId}` : null, _form: formId });
    }
  }
  // the thread of each open application: the last comment says where it stands and whose turn it is
  for (const l of lines) {
    if (!l._form || l.kind !== "file") { delete l._form; continue; }
    try {
      const d = await get(`/Registry/RegAppComments.aspx?RegistryApplicationFormId=${l._form}`);
      const rows = [...(d.querySelector("table.commentTable")?.rows ?? [])].filter((r) => !r.querySelector("th") && r.cells.length >= 2 && txt(r.cells[r.cells.length - 2]));
      const parse = (r) => { const by = txt(r.cells[r.cells.length - 1]); const m = /^(.*?)\s*(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{2}:\d{2}))?$/.exec(by); return { text: txt(r.cells[r.cells.length - 2]), who: m ? m[1].trim() : by, on: m ? iso(m[2]) : null }; };
      const all = rows.map(parse).filter((x) => x.on).sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));
      if (all[0]) { l.last_exchange = `${all[0].who}: ${all[0].text}`.slice(0, 400); l.last_exchange_on = all[0].on; l._lastWho = all[0].who; l.comments = rows.length; }
    } catch (e) { skipped.push(`${l.number}: comments not read (${e.message})`); }
    delete l._form;
  }
  // whose turn: the portal's own wording first, then who wrote last (an assessor of the authority, or us)
  const isAuthority = (who) => !!who && [...assessors].some((a) => { const [last] = a.split(","); return last && who.toLowerCase().includes(last.trim().toLowerCase()); });
  for (const l of lines) {
    if (l.kind !== "file") continue;
    l.turn = /requires info|draft|awaiting payment|returned/i.test(l.status) ? "us" : l._lastWho ? (isAuthority(l._lastWho) ? "us" : "authority") : "authority";
    delete l._lastWho;
  }
  // findings raised by TM-CAD (Quality › Findings, the list behind "My findings"): those not closed by the authority, with their text
  let findings = 0;
  try {
    { // the list of the organisation's findings, as the portal serves it to the signed-in person (the dashboard link "My findings" shows the same)
      const d = await get("/Quality/Finding/FindingList.aspx"); const T = d.querySelector('table[id$="FindingDataTable"]');
      const head = T ? [...T.rows[0].cells].map((c) => txt(c).toLowerCase()) : [];
      let phase = "";
      for (const r of T ? [...T.rows].slice(1) : []) {
        const c = [...r.cells].map((x) => txt(x));
        if (c.length === 1) { const m = /^Phase:\s*(.*?)\s*\(\d+\)$/.exec(c[0]); if (m) phase = m[1]; continue; }
        if (c.length < 8) continue;
        const off = head.length - c.length; const at = (n) => head.indexOf(n) - off;   // data rows have no cell under the first (selector) header
        // closed by the authority: only the number and the title are kept, so that S.A.M. can say when it still holds the finding open
        if (since && iso(c[at("date")]) && iso(c[at("date")]) < since) continue; // 09/12 · before the previous cycle
        const isClosed = /^closed$/i.test(phase); // 08/12 · closed findings are followed too: the whole answer comes back
        const a = r.querySelector('a[href*="FindingDetail.aspx"]'); const sev = c[at("severity")] || "";
        const l = { entity: "ASJMT", kind: "finding", number: c[at("audit") + 1] || "", title: c[at("audit") + 2] || "", level: (/\d/.exec(sev) || [""])[0] || sev, status: phase || "Open", origin: c[at("audit")] || null,
          notified: iso(c[at("date")]), due: iso(c[at("close by")]) || iso(c[at("respond by")]), url: a ? new URL(a.getAttribute("href"), location.origin).href : null,
          turn: /closed by operator|responded|awaiting (authority|review|closure)|review/i.test(phase) ? "authority" : "us", ...(isClosed ? { closed: true, turn: undefined } : {}) };
        if (a) try {
          const f = await get(a.getAttribute("href")); f.querySelectorAll("script,style,select").forEach((e) => e.remove());
          const t = txt(f.querySelector('[id*="MainContent"]') || f.body);
          const m = /Specific [A-Za-z ]*Finding\s+(.*?)\s+Applies To/.exec(t); if (m) { l.description = m[1].slice(0, 4000); const rq = /^((?:AMC|GM)\d*\s+)?[A-Z]{2,5}\.[A-Z0-9.]+(\([a-z0-9]+\))*/.exec(m[1]); if (rq) l.requirement = rq[0]; }
          const cl = /Closure Due By\s+(\d{2}\/\d{2}\/\d{4})/.exec(t); if (cl) l.due = iso(cl[1]);
          const pl = /Action Plan Due By\s+(\d{2}\/\d{2}\/\d{4})/.exec(t); if (pl) l.next_task = `Action plan due ${pl[1]}, closure due ${cl ? cl[1] : "—"}`;
        } catch (e) { skipped.push(`${l.number}: finding detail not read (${e.message})`); }
        // 08/12 · our answer, from the action plan page: root cause, corrective action plan (with the immediate action and the root cause correction)
        if (a) try {
          const id = (/FindingId=([0-9a-f-]+)/i.exec(a.getAttribute("href")) || [])[1];
          const g = await get(`/Quality/Finding/FindingAct.aspx?FindingId=${id}`); g.querySelectorAll("script,style,select").forEach((e) => e.remove());
          g.querySelectorAll("div,p,br,tr,li,h1,h2,h3,h4,h5,label,td,th,legend").forEach((e) => e.append("\n")); // a parsed page has no layout: lines from the blocks
          const T = ((g.querySelector('[id*="MainContent"]') || g.body).textContent || "").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
          const part = (from, to) => { const m = new RegExp(`${from}\\s*\\n([\\s\\S]*?)\\n\\s*(?:${to})`).exec(T); return m ? m[1].replace(/[\t ]+/g, " ").replace(/\n\s*\n+/g, "\n").trim() : ""; };
          const imm = part("Immediate Corrective Actions", "Root Cause Analysis"), rca = part("Root Cause Analysis", "Root Cause Correction|Corrective Action Plan"), cor = part("Root Cause Correction", "Corrective Action Plan"), pac = part("Corrective Action Plan", "Deadlines|Response Due By|Submission");
          if (rca) l.answer_root_cause = rca.slice(0, 7000);
          const plan = [imm && !/^no immediate/i.test(imm) ? `Immediate action: ${imm}` : "", cor ? `Root cause correction: ${cor}` : "", pac].filter(Boolean).join("\n\n");
          if (plan) l.answer_plan = plan.slice(0, 8000);
          const sub = /Submitted On\s*\n?\s*(\d{2}\/\d{2}\/\d{4})/.exec(T), acc = /Submission Accepted By\s*\n?\s*([^\n]+)/.exec(T);
          if (sub) { l.last_exchange = `Action plan submitted ${sub[1]}${acc ? `, accepted by ${acc[1].trim()}` : ""}`; l.last_exchange_on = iso(sub[1]); }
        } catch (e) { skipped.push(`${l.number}: action plan not read (${e.message})`); }
        lines.push(l); findings++;
      }
    }
  } catch (e) { skipped.push(`Findings: ${e.message}`); }
  const account = txt(document.querySelector('[id*="UserName"], .userName, .user-name')) || null;
  return { account, organisation: [...new Set(lines.map((l) => l.organisation).filter(Boolean))].join(", ") || null, lines, read, registries: regs.length, findings, skipped };
}

// METEOR (DSAC) is a single-page application: its screens load their data themselves. The reader listens to what the page receives
// (it never builds a request of its own and never touches the session token), moves from screen to screen by the address only
// (#dossiers, #dossiers/<version>, #constatations) and keeps a few fields per line. Runs in the page's own world.
async function readMeteor(opts = {}) {
  const since = opts && opts.since; // 09/12 · start of the surveillance cycle in force: older observations are not read at all
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");
  const iso = (s) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ""); return m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d{2}-\d{2}/.test(s || "") ? s.slice(0, 10) : null; };
  const plain = (h) => String(h ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 20 && !/DECONNEXION/i.test(document.body.innerText) && !document.querySelector('input[type="password"]'); i++) await sleep(500);
  if (document.querySelector('input[type="password"]') || !/DECONNEXION/i.test(document.body.innerText)) return { signIn: true };
  const head = (document.body.innerText.match(/[^\n]*-\s*[^\n]*DECONNEXION/i) || [""])[0].replace(/DECONNEXION/i, "").trim();
  const entity = /ASTONFLY/i.test(head) ? "ASFFR" : /ASTONJET/i.test(head) ? "ASJFR" : null;
  if (!entity) return { error: `METEOR account not recognised (« ${head.slice(0, 60)} »): expected ASTONJET or ASTONFLY` };
  // what the page receives, kept while we read
  const cap = [];
  if (!window.__samReaderHook) {
    window.__samReaderHook = { cap };
    const O = XMLHttpRequest.prototype.open, S = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__samU = String(u); return O.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function () { this.addEventListener("load", () => { try { if (/\/api\//.test(this.__samU)) window.__samReaderHook.cap.push({ u: this.__samU, res: this.responseText }); } catch { /* not text */ } }); return S.apply(this, arguments); };
    const F = window.fetch;
    window.fetch = async function (i) { const r = await F.apply(this, arguments); try { const u = typeof i === "string" ? i : i.url; if (/\/api\//.test(u)) r.clone().text().then((t) => window.__samReaderHook.cap.push({ u, res: t })); } catch { /* */ } return r; };
  } else window.__samReaderHook.cap = cap;
  const got = (re) => { const c = [...cap].reverse().find((x) => re.test(x.u)); if (!c) return undefined; try { return JSON.parse(c.res); } catch { return null; } };
  const go = async (hash, re, ms = 15000) => { cap.length = 0; if (location.hash === hash || /^#(dossiers|constatations)$/.test(hash)) { location.hash = "#"; await sleep(900); cap.length = 0; } location.hash = hash; const t0 = Date.now(); while (Date.now() - t0 < ms) { if (got(re) !== undefined) { await sleep(900); return true; } await sleep(250); } return false; };
  // the lists load 50 lines, then more as the page is scrolled: scroll until nothing new comes
  const rowsOf = () => { const T = [...document.querySelectorAll("table")].sort((x, y) => y.rows.length - x.rows.length)[0]; return T ? T.rows.length : 0; };
  // 09/12 · METEOR draws 50 lines, then 50 more when the list is scrolled to its end (a real scroll: the page listens to wheel / scroll).
  // Scroll until the table holds the count METEOR announces (« Nombre de constatations : N »), waiting up to 6 s for each batch.
  const loadAll = async () => {
    const want = () => { const m = /Nombre de (?:constatations|dossiers)\s*:\s*(\d+)/i.exec(document.body.innerText); return m ? Number(m[1]) : null; };
    let n = rowsOf();
    for (let i = 0; i < 60; i++) {
      const target = want(); if (target !== null ? n - 1 >= target : n < 50) break;
      const se = document.scrollingElement || document.documentElement;
      se.scrollTop = se.scrollHeight; window.scrollTo(0, se.scrollHeight);
      for (const el of document.querySelectorAll("*")) if (el.scrollHeight > el.clientHeight + 40 && el.clientHeight > 200) { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event("scroll")); }
      window.dispatchEvent(new Event("scroll")); document.dispatchEvent(new WheelEvent("wheel", { deltaY: 2000, bubbles: true }));
      let m = n; for (let k = 0; k < 24 && m <= n; k++) { await sleep(250); m = rowsOf(); }
      if (m <= n) { se.scrollTop = Math.max(0, se.scrollHeight - 2 * innerHeight); await sleep(300); continue; } // nudge up, then down again
      n = m;
    }
    return n; };
  const lines = [], skipped = [];
  // 1. dossiers (the list shows the open ones)
  if (await go("#dossiers", /\/dossier\/listForSearch/)) {
    // a search left in the list (an identifier typed earlier) would hide every other dossier: empty the search fields and let the page search again
    const typed = [...document.querySelectorAll("input.form-control, input[type=text], input[type=search]")].filter((i) => i.offsetParent && i.value);
    if (typed.length) {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      for (const i of typed) { set.call(i, ""); for (const ev of ["input", "change", "keyup"]) i.dispatchEvent(new Event(ev, { bubbles: true })); }
      const btn = [...document.querySelectorAll("button, a, input[type=button], input[type=submit]")].find((x) => /^rechercher$/i.test(String(x.innerText || x.value || "").trim()));
      if (btn) { cap.length = 0; btn.click(); const t0 = Date.now(); while (Date.now() - t0 < 15000 && got(/\/dossier\/listForSearch/) === undefined) await sleep(250); await sleep(900); skipped.push("Dossiers: a search was left in the list; it was emptied to read every dossier"); }
    }
    await loadAll();
    const seen = new Set(); const list = cap.filter((x) => /\/dossier\/listForSearch/.test(x.u)).flatMap((x) => { try { return JSON.parse(x.res) || []; } catch { return []; } }).filter((d) => d && d.dosId && !seen.has(d.dosId) && seen.add(d.dosId));
    // closed dossiers (CLOS - Approuvé, Remplacé, Accusé de réception, refusé…) stay on the portal: only the running ones are followed
    const running = list.filter((d) => !/^\s*clos/i.test(String(d.statutAffichage || "")) && d.etaCd !== "CLO");
    const recent = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
    for (const d of list) if (!running.includes(d) && iso(d.derniereVersion) && iso(d.derniereVersion) >= recent) lines.push({ entity, kind: "info", number: `#${d.identifiant}`, title: String(d.objet || "").trim(), status: String(d.statutAffichage || "").trim(), submitted_on: iso(d.derniereVersion) });
    for (const d of running) {
      const l = { entity, kind: "file", number: `#${d.identifiant}`, title: String(d.objet || "").trim(), status: String(d.statutAffichage || "").trim(), due: iso(d.echeanceSouhaitee), type_hint: String(d.categorie || "").split(".").pop(),
        url: `https://meteor-app.dsac.aviation-civile.gouv.fr/meteor-externe/#dossiers/${d.verIdLastVersion}`, submitted_on: iso(d.derniereVersion) };
      if (d.verIdLastVersion && await go(`#dossiers/${d.verIdLastVersion}`, /\/filEchange/)) {
        const arr = (x) => (Array.isArray(x) ? x : []); const v = got(/\/dossier\/getVersionDossier\//) || {}; const ag = arr(got(/\/agentDsac/)); const fils = arr(got(/\/filEchange/));
        l.assessor = ag.map((a) => a.prenomNomConcat || [a.prenom, a.nom].filter(Boolean).join(" ")).filter(Boolean).join(", ") || null;
        if (Array.isArray(v.typeDossierListDto) && v.typeDossierListDto.length) l.type_hint = `${l.type_hint} ${v.typeDossierListDto.map((t) => t.titre).join(", ")}`.trim();
        // sent to the DSAC: the version says "Envoyé par ORGANISME" (visibilite ENV) and carries its publication date. (demandeEnvoyee is another matter: it is false on dossiers that were sent.)
        const sent = !v.visibilite || v.visibilite === "ENV" || !!v.datePublication || /envoy/i.test(String(v.visibiliteAffichage || ""));
        const all = fils.flatMap((f) => arr(f.commentaireListDto).map((c) => ({ on: String(c.dateAjout || "").slice(0, 10), at: String(c.dateAjout || ""), dsac: !!c.utilisateur?.isDsac, who: [c.utilisateur?.prenom, c.utilisateur?.nom].filter(Boolean).join(" "), text: plain(c.valeur) }))).sort((a, b) => (a.at < b.at ? 1 : -1));
        if (all[0]) { l.last_exchange = `${all[0].dsac ? "DSAC, " : ""}${all[0].who}: ${all[0].text}`.slice(0, 400); l.last_exchange_on = all[0].on || null; l.comments = all.length; }
        const open = fils.some((f) => f.ouvert);
        l.turn = !sent || /remarques dsac|à traiter|non envoy|préparation|incomplet/i.test(l.status) ? "us" : all[0] && all[0].dsac && open ? "us" : "authority";
        if (!sent) l.status = `${l.status} (not sent)`;
      } else { skipped.push(`${l.number}: detail not read`); l.turn = /remarques dsac|à traiter|préparation|incomplet/i.test(l.status) ? "us" : "authority"; }
      lines.push(l);
    }
  } else skipped.push("Dossiers: the list did not load");
  // 2. constatations (the table as displayed: number, title, level, limit date, state and status, surveillance act)
  let observations = 0; const closedCount = 0;
  if (await go("#constatations", /\/constatations\/(\?|$)/)) {
    await sleep(1200); await loadAll();
    // 09/12 · the notification date of each constatation, from what the list received (any field named like « notification »): an observation
    // notified more than 24 months ago is history (no surveillance cycle is longer) and is not opened one by one — Astonjet SAS has ~140
    const notifOf = new Map();
    for (const x of cap.filter((y) => /\/constatations\/(\?|$)/.test(y.u))) { let arr; try { arr = JSON.parse(x.res); } catch { continue; }
      const list = Array.isArray(arr) ? arr : Array.isArray(arr?.content) ? arr.content : Array.isArray(arr?.liste) ? arr.liste : [];
      for (const o of list) { if (!o || typeof o !== "object") continue; const id = Object.values(o).find((v) => typeof v === "number" || /^\d{5,}$/.test(String(v)));
        const k = Object.keys(o).find((kk) => /notif/i.test(kk) && o[kk]); if (id !== undefined && k) notifOf.set(String(id), iso(String(o[k]))); } }
    const histBefore = new Date(Date.now() - 730 * 86400000).toISOString().slice(0, 10);
    const T = [...document.querySelectorAll("table")].find((t) => /Intitul/i.test(txt(t.tHead || t.rows[0])));
    const rows = T ? [...T.tBodies[0].rows] : [];

    for (const r of rows) {
      const c = [...r.cells].map((td) => (td.children.length > 1 ? [...td.children].map(txt).filter(Boolean).join(", ") : txt(td))); if (c.length < 6) continue;
      const [num, title, level, limit, state, act] = c;
      // 08/12 · observations are imported too (S.A.M. handles them internally; no answer is written back on METEOR): open while the
      // METEOR state is « En cours », closed history once « Sans suite » / « Clôturé »
      if (/observation/i.test(level) || /class[ée]e|non suivie/i.test(state)) { observations++;
        const nd = notifOf.get(String(num)) || null;
        if (since && nd && nd < since) continue; // before the cycle in force: not wanted in S.A.M.
        const done = /^(sans suite|cl[oô]tur|clos|ferm)/i.test(state) || (!since && !!nd && nd < histBefore);
        lines.push({ entity, kind: "finding", closed: done, number: `#${num}`, title, level: "Observation", status: state, origin: act, url: `https://meteor-app.dsac.aviation-civile.gouv.fr/meteor-externe/#constatation/${num}`, turn: done ? undefined : "us", observation: true, notified: nd });
        continue; }
      if (since && notifOf.get(String(num)) && notifOf.get(String(num)) < since) continue; // 09/12 · before the previous cycle
      if (/^(sans suite|cl[oô]tur|clos|ferm)/i.test(state)) { lines.push({ entity, kind: "finding", closed: true, number: `#${num}`, title, level, status: state, origin: act, url: `https://meteor-app.dsac.aviation-civile.gouv.fr/meteor-externe/#constatation/${num}` }); continue; }
      lines.push({ entity, kind: "finding", number: `#${num}`, title, level, due: iso(limit), status: state, origin: act, url: `https://meteor-app.dsac.aviation-civile.gouv.fr/meteor-externe/#constatation/${num}`, turn: /attente de correction|à traiter|réponse attendue|refus/i.test(state) ? "us" : "authority" });
    }
    // 3. each constatation followed: the page loads its description, its corrective actions and the exchanges; the reader keeps the text
    // 09/12 · METEOR numbers its constatations in time order: followed from the newest, the first one notified before `since` means every
    // lower number is older too — they are dropped without being opened (Astonjet SAS: 184 constatations, most from 2019-2022)
    const idOf = (x) => Number(String(x.number).replace(/\D/g, "")) || 0; let floor = 0;
    for (const l of lines.filter((x) => x.kind === "finding").sort((a, b) => idOf(b) - idOf(a))) {
      if (floor && idOf(l) < floor) { l._drop = true; continue; }
      if (l.closed && l.observation) continue; // a closed observation of the period: kept from the list, not opened
      const num = l.number.slice(1); const at = (p) => new RegExp(`/constatations/${num}/${p}`);
      if (!(await go(`#constatation/${num}`, at("description")))) { skipped.push(`${l.number}: detail not read`); continue; }
      await sleep(900);
      const d = got(at("description")) || {}; const ac = got(at("actionsCorrectives")) || {}; const ex = got(at("echangeAnalyse"));
      { const hdr = (document.body.innerText.match(/ASTON\w*\s*-\s*[^\n]*\([^)]*\)[^\n]*/i) || [""])[0]; const tail = /\)\s*-\s*(.+)$/.exec(hdr); if (tail && !l.status.includes(tail[1].trim())) { l.status = `${l.status} · ${tail[1].trim()}`; if (/valider/i.test(tail[1])) l.turn = "authority"; } }
      l.description = plain(d.constatation).slice(0, 4000) || null;
      // 08/12 · our answer as METEOR holds it: the cause analysis, then each corrective action (its page: full text, comments, proofs)
      try {
        const T = document.body.innerText;
        const cm = /\nAnalyse des causes\n([\s\S]*?)\n(?:MODIFIER L.ANALYSE DES CAUSES|RÉPONDRE|Actions correctives\n)/.exec(T);
        const cause = cm ? cm[1].replace(/MODIFIER L.ANALYSE DES CAUSES|RÉPONDRE/g, "").trim() : ""; // an empty analysis shows only its buttons
        if (cause) l.answer_root_cause = cause.slice(0, 7000);
        const acts = [...document.querySelectorAll('a[href*="/actionCorrective/"]')].map((a) => { const tr = a.closest("tr"); const c = tr ? [...tr.cells].map((x) => txt(x)) : []; return { href: a.getAttribute("href"), date: c[1] || "", done: c[2] || "", state: c[3] || "" }; });
        const plan = [], proofs = [];
        for (let i = 0; i < acts.length; i++) {
          const A = acts[i]; location.hash = A.href.replace(/^#?/, "#");
          // the page of THIS action, with its values drawn (« action i/n » in the title, a date under « Date de mise en oeuvre max »)
          const drawn = () => { const P = document.body.innerText; return new RegExp(`action ${i + 1}\\/${acts.length}`, "i").test(P) && /Date de mise en oeuvre max\n\d{2}\/\d{2}\/\d{4}/.test(P) && /\nHistorique\n/.test(P); };
          for (let k = 0; k < 40 && !drawn(); k++) await sleep(250);
          await sleep(300);
          const P = document.body.innerText;
          const desc = (/\nDescription\n(?:MODIFIER\n)?[\s\S]*?\nDescription\n([\s\S]*?)\nExplications \/ commentaires\n/.exec(P) || /\nDescription\n([\s\S]*?)\nExplications \/ commentaires\n/.exec(P) || [])[1]?.trim() || "";
          const com = (/\nExplications \/ commentaires\n([\s\S]*?)\nPreuves\n/.exec(P) || [])[1]?.trim() || "";
          const prf = ((/\nPreuves\n([\s\S]*?)\nHistorique\n/.exec(P) || [])[1] || "").split("\n").map((x) => x.trim()).filter((x) => x && !/^ajouter$/i.test(x));
          plan.push(`${i + 1}. ${desc || "(no description)"} — mise en œuvre : ${/oui/i.test(A.done) ? "Oui" : "Non"}${A.date ? ` (${A.date})` : ""}${A.state ? ` — ${A.state}` : ""}${com ? `\n   ${com.replace(/\n/g, "\n   ")}` : ""}`);
          if (prf.length) proofs.push(`Action ${i + 1}: ${prf.join(", ")}`);
        }
        if (plan.length) l.answer_plan = plan.join("\n").slice(0, 8000);
        if (proofs.length) l.answer_proof = proofs.join("\n").slice(0, 4000);
        if (acts.length) { location.hash = `#constatation/${num}`; await sleep(600); }
      } catch (e) { skipped.push(`${l.number}: answer not read (${e && e.message || e})`); }
      l.requirement = [(Array.isArray(d.referenceListDto) ? d.referenceListDto.map((r) => r.label).join(", ") : ""), plain(d.detailRefReglementaire)].filter(Boolean).join(" ").slice(0, 300) || null;
      l.notified = iso(d.dateNotification); if (d.acteLibelle) l.origin = String(d.acteLibelle).trim();
      if (since && l.notified && l.notified < since) { l._drop = true; floor = idOf(l); continue; } // seen only now: before the previous cycle
      if (Array.isArray(ac.actionList)) l.actions = ac.actionList.length;
      if (Array.isArray(ex) && ex.length) { // the last exchange, whatever the field names: the longest text and the latest date of the last item
        const flat = (o, out = []) => { for (const v of Object.values(o || {})) { if (v && typeof v === "object") flat(v, out); else if (typeof v === "string") out.push(v); } return out; };
        const items = ex.map((e) => { const ss = flat(e); return { on: ss.map(iso).filter(Boolean).sort().pop() || null, text: ss.map(plain).filter((t) => !/^\d{4}-\d{2}-\d{2}/.test(t)).sort((a, b) => b.length - a.length)[0] || "" }; }).sort((a, b) => String(a.on).localeCompare(String(b.on)));
        const last = items[items.length - 1]; if (last && last.text) { l.last_exchange = last.text.slice(0, 400); l.last_exchange_on = last.on; }
      }
    }
  } else skipped.push("Constatations: the list did not load");
  location.hash = "#";
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i]._drop) lines.splice(i, 1);
  return { account: head, entity, lines, observations, skipped, closed: typeof closedCount === "number" ? closedCount : 0 };
}

// 08/12 · « ↑ Prepare on METEOR »: runs in the METEOR tab (page world), on #constatation/<ref>. It shows a S.A.M. panel listing our answer
// (root cause, then each corrective action not yet on the portal). Each « Fill » opens the portal's own form (Modifier l'analyse des causes,
// Ajouter une action) and types our text in it. It NEVER clicks Sauvegarder, Répondre or Envoyer: the person checks and saves on METEOR.
async function prepareMeteor(a) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  for (let i = 0; i < 20 && !/DECONNEXION/i.test(document.body.innerText) && !document.querySelector('input[type="password"]'); i++) await sleep(500);
  if (document.querySelector('input[type="password"]') || !/DECONNEXION/i.test(document.body.innerText)) return { signIn: true };
  const head = (document.body.innerText.match(/[^\n]*-\s*[^\n]*DECONNEXION/i) || [""])[0];
  const acct = /ASTONFLY/i.test(head) ? "ASFFR" : /ASTONJET/i.test(head) ? "ASJFR" : null;
  if (a.entity && acct && acct !== a.entity) return { error: `METEOR is signed in with the ${acct === "ASFFR" ? "ASTONFLY" : "ASTONJET"} account; ${a.number} belongs to ${a.entity}. Sign in with the right account and click again.` };
  const want = `#constatation/${a.ref}`; if (location.hash !== want) { location.hash = want; }
  // the constatation is drawn: its number in the title and the « Actions correctives » block
  const ready = () => new RegExp(`#\\s*${a.ref}\\b`).test(document.body.innerText) && /actions correctives/i.test(document.body.innerText) && [...document.querySelectorAll("button")].some((b) => /^ajouter$/i.test(String(b.innerText || "").trim()));
  for (let i = 0; i < 40 && !ready(); i++) await sleep(500);
  if (!ready()) return { error: `Constatation #${a.ref} did not open on METEOR.` };
  await sleep(600);
  const setVal = (el, v) => { const P = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(P, "value").set.call(el, v); for (const ev of ["input", "change", "keyup", "blur"]) el.dispatchEvent(new Event(ev, { bubbles: true })); };
  const btn = (re, root = document) => [...root.querySelectorAll("button")].find((b) => b.offsetParent && re.test(String(b.innerText || "").trim()));
  const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
  // what the portal already shows
  const portalActions = [...document.querySelectorAll('a[href*="/actionCorrective/"]')].map((x) => norm(x.textContent).slice(0, 60));
  const causeBlock = [...document.querySelectorAll("h1,h2,h3,h4,h5,.title,legend")].find((z) => /^analyse des causes$/i.test(String(z.innerText || "").trim()));
  const causeNow = norm(causeBlock ? (causeBlock.parentElement || causeBlock).innerText.replace(/^\s*analyse des causes/i, "").replace(/modifier l.analyse des causes[\s\S]*$/i, "") : "");
  const steps = [];
  const canEdit = !!btn(/modifier l.analyse des causes/i);
  if (a.cause) steps.push({ kind: "cause", label: "Analyse des causes", done: (causeNow && causeNow.includes(norm(a.cause).slice(0, 150))) || (!canEdit && !!causeNow), locked: !canEdit && !causeNow });
  let already = 0;
  for (const x of a.actions || []) { const on = portalActions.some((p) => p && norm(x.description).slice(0, 60).startsWith(p.slice(0, 40))); if (on) already++; steps.push({ kind: "action", label: x.description, x, done: on }); }
  const fill = async (st) => {
    if (st.kind === "cause") {
      const b = btn(/modifier l.analyse des causes/i); if (b) { b.scrollIntoView({ block: "center" }); b.click(); }
      let ta; for (let i = 0; i < 20 && !(ta = document.getElementById("consAnalyseDisplay.analyse")); i++) await sleep(250);
      if (!ta) return "the cause form did not open";
      setVal(ta, a.cause); ta.scrollIntoView({ block: "center" }); ta.focus(); return null;
    }
    // the « Ajouter » that follows the « Actions correctives » heading (the other one adds an organisation user)
    const h = [...document.querySelectorAll("h1,h2,h3,h4,h5,.title,legend")].find((z) => /^actions correctives$/i.test(String(z.innerText || "").trim()));
    const adds = [...document.querySelectorAll("button")].filter((z) => z.offsetParent && /^ajouter$/i.test(String(z.innerText || "").trim()));
    const b = (h && adds.find((z) => h.compareDocumentPosition(z) & Node.DOCUMENT_POSITION_FOLLOWING)) || adds[0];
    if (!b) return "the « Ajouter » button was not found"; b.click();
    let d; for (let i = 0; i < 20 && !(d = document.getElementById("actionCorrectiveCreation.description")); i++) await sleep(250);
    if (!d) return "the new action form did not open";
    const date = document.getElementById("actionCorrectiveCreation.date"); if (date && st.x.date) setVal(date, fr(st.x.date));
    const radios = [...document.querySelectorAll('input[type="radio"]')].filter((r) => r.offsetParent && r.labels && r.labels[0]);
    const r = radios.find((z) => new RegExp(`^${st.x.done ? "oui" : "non"}$`, "i").test(z.labels[0].innerText.trim())); if (r) r.click();
    setVal(d, st.x.description); const c = document.getElementById("actionCorrectiveCreation.explications"); if (c && st.x.comments) setVal(c, st.x.comments);
    d.focus(); return null;
  };
  // the panel
  document.getElementById("sam-prepare")?.remove();
  const P = document.createElement("div"); P.id = "sam-prepare";
  P.style.cssText = "position:fixed;left:70px;bottom:16px;z-index:2147483646;width:420px;max-height:70vh;overflow:auto;background:#0d2a3f;color:#fff;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.35);font:13px/1.4 system-ui,sans-serif;padding:12px 14px";
  P.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>S.A.M. · ${a.number} → #${a.ref}</b><button id="sam-x" style="background:none;border:0;color:#fff;font-size:18px;cursor:pointer">×</button></div>
    <div style="opacity:.85;margin-bottom:8px">« Fill » opens the METEOR form and types our answer. Check it, then click <b>SAUVEGARDER</b> on METEOR yourself. S.A.M. never saves, replies or sends.</div><div id="sam-steps"></div>`;
  document.body.appendChild(P); P.querySelector("#sam-x").onclick = () => P.remove();
  const L = P.querySelector("#sam-steps");
  steps.forEach((st, i) => {
    const row = document.createElement("div"); row.style.cssText = "border-top:1px solid rgba(255,255,255,.15);padding:7px 0;display:flex;gap:8px;align-items:flex-start";
    const txt = document.createElement("div"); txt.style.flex = "1"; txt.textContent = `${i + 1}. ${st.kind === "cause" ? "Analyse des causes" : "Action : " + st.label.slice(0, 110)}${st.kind === "action" && st.x.date ? ` (${fr(st.x.date)}, ${st.x.done ? "mise en œuvre" : "à mettre en œuvre"})` : ""}`;
    const b = document.createElement("button"); b.style.cssText = "background:#12a5e5;color:#fff;border:0;border-radius:6px;padding:5px 10px;cursor:pointer;white-space:nowrap";
    if (st.done) { b.textContent = "already on METEOR"; b.disabled = true; b.style.background = "#4a5f71"; }
    else { b.textContent = st.kind === "cause" && causeNow ? "Replace METEOR's text" : "Fill"; if (st.kind === "cause" && causeNow) txt.textContent += " (METEOR already holds a different text: Fill replaces it, Annuler keeps it)"; b.onclick = async () => { b.textContent = "…"; const err = await fill(st); b.textContent = err ? "retry" : "filled: check and save"; b.style.background = err ? "#e20612" : "#0a7a3c"; if (err) txt.title = err; }; }
    row.append(txt, b); L.appendChild(row);
  });
  if (!steps.length) L.textContent = "Nothing to fill.";
  return { steps: steps.filter((s) => !s.done).length, already };
}

// 08/12 · « ↑ Prepare on TMCAD » (tmcad.totalaoc.com, Quality › Findings). Step 1, in any TMCAD page: find the finding by its number
// in the list behind « My findings » and give back the address of its action plan page (FindingAct.aspx).
async function locateTmcadFinding(a) {
  if (/login/i.test(location.pathname) || document.querySelector('input[type="password"]')) return { signIn: true };
  const r = await fetch("/Quality/Finding/FindingList.aspx", { credentials: "include" }); if (!r.ok) return { error: `Findings list: ${r.status}` };
  const d = new DOMParser().parseFromString(await r.text(), "text/html");
  const want = String(a.ref).replace(/^#/, "").trim();
  const row = [...d.querySelectorAll('table[id$="FindingDataTable"] tr')].find((tr) => [...tr.cells].some((c) => c.textContent.replace(/\s+/g, " ").trim() === want));
  const link = row && row.querySelector('a[href*="FindingDetail.aspx"]');
  if (!link) return { error: `Finding ${want} not found in TMCAD (Quality › Findings).` };
  const id = (/FindingId=([0-9a-f-]+)/i.exec(link.getAttribute("href")) || [])[1];
  return { url: `${location.origin}/Quality/Finding/FindingAct.aspx?FindingId=${id}` };
}
// Step 2, on the action plan page: a S.A.M. panel; each « Fill » types our text in the TMCAD field under its label. It never clicks Save,
// Submit or Sign off: the person checks and saves / submits on TMCAD.
async function prepareTmcad(a) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 20 && !document.querySelector("textarea, .readonly, [id*='ReadOnly']") ; i++) await sleep(300);
  if (/login/i.test(location.pathname) || document.querySelector('input[type="password"]')) return { signIn: true };
  if (/read only/i.test(document.body.innerText) && !document.querySelector("textarea:not([disabled])")) return { error: `TMCAD shows ${a.ref} read only (closed, or the action plan was already submitted: un-submit it on TMCAD first).` };
  const setVal = (el, v) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(el, v); for (const ev of ["input", "change", "keyup", "blur"]) el.dispatchEvent(new Event(ev, { bubbles: true })); };
  // the textarea that follows a label in the page
  const fieldAfter = (re) => { const all = [...document.querySelectorAll("label, span, div, td, th, h3, h4, legend")].filter((e) => e.children.length === 0 && re.test(String(e.textContent || "").replace(/\s+/g, " ").trim()));
    for (const l of all) { const tas = [...document.querySelectorAll("textarea")].filter((t) => !t.disabled && t.offsetParent && (l.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); if (tas[0]) return tas[0]; } return null; };
  const fr = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
  const plan = a.planText || (a.actions || []).map((x, i) => `${i + 1}. ${x.description}${x.date ? ` (${x.done ? "done" : "due"} ${fr(x.date)})` : ""}${x.comments ? `\n   ${x.comments}` : ""}`).join("\n");
  const steps = [
    { label: "Immediate Corrective Actions", re: /^immediate corrective actions?\*?$/i, text: a.immediate || "" },
    { label: "Root Cause Analysis", re: /^root cause analysis\*?$/i, text: a.cause || "" },
    { label: "Corrective Action Plan", re: /^corrective action plan\*?$/i, text: plan },
  ].filter((s) => s.text);
  document.getElementById("sam-prepare")?.remove();
  const P = document.createElement("div"); P.id = "sam-prepare";
  P.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483646;width:420px;max-height:70vh;overflow:auto;background:#0d2a3f;color:#fff;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.35);font:13px/1.4 system-ui,sans-serif;padding:12px 14px";
  P.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>S.A.M. · ${a.number} → TMCAD ${a.ref}</b><button id="sam-x" style="background:none;border:0;color:#fff;font-size:18px;cursor:pointer">×</button></div>
    <div style="opacity:.85;margin-bottom:8px">« Fill » types our answer in the TMCAD field. Check it, write the « Root Cause Correction » if TMCAD asks for it, then save and submit on TMCAD yourself. S.A.M. never saves or submits.</div><div id="sam-steps"></div>`;
  document.body.appendChild(P); P.querySelector("#sam-x").onclick = () => P.remove();
  const L = P.querySelector("#sam-steps"); let missing = 0;
  steps.forEach((st, i) => {
    const row = document.createElement("div"); row.style.cssText = "border-top:1px solid rgba(255,255,255,.15);padding:7px 0;display:flex;gap:8px;align-items:flex-start";
    const txt = document.createElement("div"); txt.style.flex = "1"; txt.textContent = `${i + 1}. ${st.label}: ${st.text.slice(0, 120)}${st.text.length > 120 ? "…" : ""}`;
    const b = document.createElement("button"); b.style.cssText = "background:#12a5e5;color:#fff;border:0;border-radius:6px;padding:5px 10px;cursor:pointer;white-space:nowrap";
    const f = fieldAfter(st.re);
    if (!f) { missing++; b.textContent = "field not found"; b.disabled = true; b.style.background = "#4a5f71"; }
    else if (f.value.replace(/\s+/g, " ").trim() === st.text.replace(/\s+/g, " ").trim()) { b.textContent = "already on TMCAD"; b.disabled = true; b.style.background = "#4a5f71"; }
    else { b.textContent = f.value.trim() ? "Replace" : "Fill"; b.onclick = () => { setVal(f, st.text); f.scrollIntoView({ block: "center" }); f.focus(); b.textContent = "filled: check and save"; b.style.background = "#0a7a3c"; }; }
    row.append(txt, b); L.appendChild(row);
  });
  if (!steps.length) L.textContent = "Nothing to fill.";
  return { steps: steps.length - missing, missing };
}
