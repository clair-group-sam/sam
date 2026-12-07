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
        const [inj] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: P.reader, world: P.world || "ISOLATED" });
        const res = inj?.result ?? { error: "Nothing read" };
        results.push({ portal: key, label: P.label, ...res });
        // 07/12 · not signed in: the tab stays open and comes to the front, so the person signs in there and clicks again
        if (res.signIn) { try { await chrome.tabs.update(tab.id, { active: true }); } catch { /* */ } tab = null; }
      } catch (e) { results.push({ portal: key, label: P.label, error: String(e && e.message || e) }); }
      finally { if (tab) { try { await chrome.tabs.remove(tab.id); } catch { /* already closed */ } if (P.visible && port.sender?.tab?.id) try { await chrome.tabs.update(port.sender.tab.id, { active: true }); } catch { /* S.A.M. tab gone */ } } }
    }
    say({ done: true, results }); try { port.disconnect(); } catch { /* */ }
  });
});
