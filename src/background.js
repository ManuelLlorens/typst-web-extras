// Service worker: hosts the typstyle WebAssembly formatter and answers
// requests relayed by the content script (src/content/bridge.js).
import * as typstyle from "../vendor/typstyle/typstyle_wasm_bg.js";

const WASM_URL = chrome.runtime.getURL("vendor/typstyle/typstyle_wasm_bg.wasm");

/** Default typstyle options (see typstyle Config). Can be made configurable later. */
const DEFAULT_CONFIG = {
  tab_spaces: 2,
  max_width: 80,
};

let ready = null;

function initTypstyle() {
  if (!ready) {
    ready = (async () => {
      const bytes = await (await fetch(WASM_URL)).arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, {
        "./typstyle_wasm_bg.js": typstyle,
      });
      typstyle.__wbg_set_wasm(instance.exports);
      instance.exports.__wbindgen_start();
    })().catch((err) => {
      ready = null; // allow a retry on the next request
      throw err;
    });
  }
  return ready;
}

/**
 * Formats `text`. When `from < to` only that range is formatted; typstyle may
 * widen it to the enclosing syntax nodes and reports the range it replaced.
 * @returns {{text: string, start: number, end: number}} replacement for text.slice(start, end)
 */
async function format({ text, from, to, config }) {
  await initTypstyle();
  const cfg = { ...DEFAULT_CONFIG, ...(config || {}) };
  if (typeof from === "number" && typeof to === "number" && from < to) {
    const res = typstyle.format_range(text, from, to, cfg);
    try {
      return { text: res.text, start: res.start, end: res.end };
    } finally {
      res.free();
    }
  }
  return { text: typstyle.format(text, cfg), start: 0, end: text.length };
}

const handlers = { format };

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handler = msg && handlers[msg.op];
  if (!handler) return false;
  Promise.resolve()
    .then(() => handler(msg.args || {}))
    .then(
      (result) => sendResponse({ ok: true, result }),
      (err) => sendResponse({ ok: false, error: String(err?.message ?? err) }),
    );
  return true; // async response
});
