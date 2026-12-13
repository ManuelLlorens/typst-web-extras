// Isolated-world relay: the page-world script (src/main/typst-ui.js) cannot use
// chrome.* APIs, so it sends requests through DOM events and this script
// forwards them to the service worker. Payloads travel as JSON strings so they
// cross the world boundary safely.
(() => {
  const REQ = "typstext:request";
  const RES = "typstext:response";
  const ALLOWED_OPS = new Set(["format", "checkPackages", "packageVersions"]);

  // Folder colours live in chrome.storage.sync (synced with the Chrome
  // profile) as { folderColors: { <Typst folder id>: <colour id> } }. Handled
  // here: content scripts can use chrome.storage without the service worker.
  const FOLDER_COLORS = "folderColors";
  const FOLDER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  const COLOR_ID_RE = /^[a-z]{1,16}$/;
  const LOCAL_OPS = {
    async getFolderColors() {
      const got = await chrome.storage.sync.get(FOLDER_COLORS);
      return got[FOLDER_COLORS] ?? {};
    },
    async setFolderColor(args) {
      const { id, color } = args ?? {};
      if (typeof id !== "string" || !FOLDER_ID_RE.test(id)) throw new Error("Invalid folder id");
      if (color !== null && (typeof color !== "string" || !COLOR_ID_RE.test(color))) throw new Error("Invalid colour");
      const colors = { ...((await chrome.storage.sync.get(FOLDER_COLORS))[FOLDER_COLORS] ?? {}) };
      if (color) colors[id] = color;
      else delete colors[id];
      await chrome.storage.sync.set({ [FOLDER_COLORS]: colors });
      return colors;
    },
  };

  // Changes made in another tab or on another computer reach open pages.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync" || !(FOLDER_COLORS in changes)) return;
      const colors = changes[FOLDER_COLORS].newValue ?? {};
      document.dispatchEvent(new CustomEvent("typstext:folder-colors", { detail: JSON.stringify(colors) }));
    });
  } catch {
    // no storage permission (older build): colours just do not sync live
  }

  document.addEventListener(REQ, async (ev) => {
    let id;
    let reply;
    try {
      const req = JSON.parse(ev.detail);
      id = req.id;
      if (!ALLOWED_OPS.has(req.op) && !Object.hasOwn(LOCAL_OPS, req.op)) throw new Error(`Operation not allowed: ${req.op}`);
      // After the extension is reloaded, updated or reinstalled, the copy of
      // this script left in an open page loses chrome.runtime (or its id).
      const runtime = globalThis.chrome?.runtime;
      if (!runtime?.id || typeof runtime.sendMessage !== "function") throw new Error("Extension context invalidated.");
      if (Object.hasOwn(LOCAL_OPS, req.op)) reply = { ok: true, result: await LOCAL_OPS[req.op](req.args) };
      else reply = await runtime.sendMessage({ op: req.op, args: req.args });
      if (!reply) throw new Error("No response from the extension");
    } catch (err) {
      const msg = String(err?.message ?? err);
      reply = {
        ok: false,
        error: /context invalidated/i.test(msg)
          ? "The extension was updated: please reload the page."
          : msg,
      };
    }
    document.dispatchEvent(new CustomEvent(RES, { detail: JSON.stringify({ id, ...reply }) }));
  });
})();
