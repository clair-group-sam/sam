// S.A.M. Reader · opens each portal in a tab of the person's own session, reads it (GET requests only, nothing is clicked,
// saved or sent on the portal), closes the tab and hands the lines to the S.A.M. page that asked. No credentials: a portal that
// shows its sign-in page is reported as "sign in", never filled.
importScripts("readers.js");
const PORTALS = {
  tmcad: { label: "TMCAD (Transport Malta)", url: "https://tmcad.totalaoc.com/Registry/ApplicationForms.aspx?RegistrySubsystemId=ae125e83-db96-470f-a65e-03fa3339d90d&menusrc=menu", reader: readTmcad },
  meteor: { label: "METEOR (DSAC)", url: "https://meteor-app.dsac.aviation-civile.gouv.fr/meteor-externe/", reader: readMeteor, world: "MAIN", visible: true } // a single-page application only draws and scrolls its lists in a visible tab,
};
const loaded = (tabId) => new Promise((res) => { const t = setTimeout(() => { chrome.tabs.onUpdated.removeListener(l); res(); }, 30000);
  const l = (id, info) => { if (id === tabId && info.status === "complete") { clearTimeout(t); chrome.tabs.onUpdated.removeListener(l); res(); } }; chrome.tabs.onUpdated.addListener(l); });
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "sam-read") return;
  let alive = true; port.onDisconnect.addListener(() => { alive = false; });
  const say = (m) => { if (alive) try { port.postMessage(m); } catch { /* page gone */ } };
  port.onMessage.addListener(async (req) => {
    const results = [];
    for (const key of req.portals || []) {
      const P = PORTALS[key]; if (!P) { results.push({ portal: key, error: "Unknown portal" }); continue; }
      say({ progress: `Opening ${P.label}…` });
      let tab = null;
      try {
        tab = await chrome.tabs.create({ url: P.url, active: !!P.visible }); await loaded(tab.id);
        say({ progress: `Reading ${P.label}…` });
        // 08/12 · a full reading takes minutes: Chrome stops an extension call that lasts more than 5 minutes. The reader is started in the
        // portal's tab and S.A.M. asks every few seconds whether it has finished (short calls, the progress keeps the page informed).
        const world = P.world || "ISOLATED";
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, world, files: ["readers.js"] }); // the readers, defined in that world
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, world, args: [P.reader.name, { since: req.since || null }], func: (name, opts) => {
          window.__samRead = { done: false };
          Promise.resolve().then(() => window[name](opts)).then((r) => { window.__samRead = { done: true, r }; }, (e) => { window.__samRead = { done: true, r: { error: String(e && e.message || e) } }; }); } });
        let res = null; const t0 = Date.now();
        while (!res && Date.now() - t0 < 60 * 60000) {
          await new Promise((r) => setTimeout(r, 3000));
          const [p] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world, func: () => (window.__samRead && window.__samRead.done ? window.__samRead.r : null) });
          if (p?.result) res = p.result; else say({ progress: `Reading ${P.label}… ${Math.round((Date.now() - t0) / 1000)} s` });
        }
        if (!res) res = { error: "The reading did not finish in 60 minutes" };
        results.push({ portal: key, label: P.label, ...res });
        // 07/12 · not signed in: the tab stays open and comes to the front, so the person signs in there and clicks again
        if (res.signIn) { try { await chrome.tabs.update(tab.id, { active: true }); } catch { /* */ } tab = null; }
      } catch (e) { results.push({ portal: key, label: P.label, error: String(e && e.message || e) }); }
      finally { if (tab) { try { await chrome.tabs.remove(tab.id); } catch { /* already closed */ } if (P.visible && port.sender?.tab?.id) try { await chrome.tabs.update(port.sender.tab.id, { active: true }); } catch { /* S.A.M. tab gone */ } } }
    }
    say({ done: true, results }); try { port.disconnect(); } catch { /* */ }
  });
});

// 08/12 · « ↑ Prepare »: opens (or reuses) the portal tab, goes to the finding and shows the S.A.M. panel there. The tab stays open: the
// person checks and saves on the portal. Nothing is saved, replied or sent by the extension.
const PREPARE = {
  meteor: { label: "METEOR (DSAC)", host: "meteor-app.dsac.aviation-civile.gouv.fr", url: (ref) => `https://meteor-app.dsac.aviation-civile.gouv.fr/meteor-externe/#constatation/${ref}`, fn: prepareMeteor },
  // TMCAD: first the dashboard (to find the finding by its number), then its action plan page
  tmcad: { label: "TMCAD (Transport Malta)", host: "tmcad.totalaoc.com", url: () => "https://tmcad.totalaoc.com/", locate: locateTmcadFinding, fn: prepareTmcad, world: "ISOLATED" },
};
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "sam-prepare") return;
  let alive = true; port.onDisconnect.addListener(() => { alive = false; });
  const say = (m) => { if (alive) try { port.postMessage(m); } catch { /* */ } };
  port.onMessage.addListener(async (a) => {
    const P = PREPARE[a.portal];
    if (!P) { say({ done: true, result: { error: "Unknown portal" } }); return; }
    try {
      say({ progress: `Opening ${P.label}…` });
      const [old] = await chrome.tabs.query({ url: `https://${P.host}/*` });
      const tab = old ? await chrome.tabs.update(old.id, { url: P.url(a.ref), active: true }) : await chrome.tabs.create({ url: P.url(a.ref), active: true });
      if (tab.windowId) try { await chrome.windows.update(tab.windowId, { focused: true }); } catch { /* */ }
      if (old && P.url(a.ref).includes("#")) await new Promise((r) => setTimeout(r, 1500)); else await loaded(tab.id); // a hash change on an open tab fires no « complete »
      if (P.locate) { // find the finding's page, then open it
        say({ progress: "Finding it on the portal…" });
        const [loc] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: P.locate, args: [a], world: "ISOLATED" });
        const r = loc?.result ?? { error: "Not found" };
        if (!r.url) { say({ done: true, result: r }); return; }
        await chrome.tabs.update(tab.id, { url: r.url, active: true }); await loaded(tab.id);
      }
      say({ progress: "Showing our answer on the portal…" });
      const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: P.fn, args: [a], world: P.world || "MAIN" });
      say({ done: true, result: inj?.result ?? { error: "Nothing done" } });
    } catch (e) { say({ done: true, result: { error: String(e && e.message || e) } }); }
  });
});
