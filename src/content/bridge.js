// Isolated-world relay: the page-world script (src/main/typst-ui.js) cannot use
// chrome.* APIs, so it sends requests through DOM events and this script
// forwards them to the service worker. Payloads travel as JSON strings so they
// cross the world boundary safely.
(() => {
  const REQ = "typstext:request";
  const RES = "typstext:response";
  const ALLOWED_OPS = new Set(["format", "checkPackages"]);

  document.addEventListener(REQ, async (ev) => {
    let id;
    let reply;
    try {
      const req = JSON.parse(ev.detail);
      id = req.id;
      if (!ALLOWED_OPS.has(req.op)) throw new Error(`Operación no permitida: ${req.op}`);
      reply = await chrome.runtime.sendMessage({ op: req.op, args: req.args });
      if (!reply) throw new Error("Sin respuesta de la extensión");
    } catch (err) {
      const msg = String(err?.message ?? err);
      reply = {
        ok: false,
        error: /context invalidated/i.test(msg)
          ? "La extensión se ha actualizado: recarga la página."
          : msg,
      };
    }
    document.dispatchEvent(new CustomEvent(RES, { detail: JSON.stringify({ id, ...reply }) }));
  });
})();
