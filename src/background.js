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
  return { text: sortImports(typstyle.format(text, cfg)), start: 0, end: text.length };
}

// ---------------------------------------------------------------------------
// Import ordering
// ---------------------------------------------------------------------------
/**
 * Group of an import source: project files first, then the user's packages
 * (@local), then other namespaces, then Typst Universe (@preview).
 */
export function importGroup(source) {
  if (!source.startsWith("@")) return 0;
  if (source.startsWith("@local/")) return 1;
  if (source.startsWith("@preview/")) return 3;
  return 2;
}

const IMPORT_START_RE = /^#import\s+"([^"\\]*)"/;

/** Net parenthesis depth of a line, ignoring strings and // comments. */
function parenDelta(line) {
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "/" && line[i + 1] === "/") break;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
  }
  return depth;
}

/**
 * Reorders each block of consecutive top-level `#import "…"` statements by
 * importGroup, keeping the relative order inside a group. A blank line, a
 * comment or any other line ends a block, so the user's own grouping is kept,
 * and an import of a module value (`#import cetz.draw: line`) is never moved
 * because it may depend on an import above it. Raw blocks are left alone.
 */
export function sortImports(text) {
  const lines = text.split("\n");
  const out = [];
  let run = []; // [{group, lines}]
  let inRaw = false;

  const flush = () => {
    if (run.length > 1) run.sort((a, b) => a.group - b.group); // stable
    for (const s of run) out.push(...s.lines);
    run = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = !inRaw && line.match(IMPORT_START_RE);
    if (!m) {
      flush();
      if (((line.match(/`{3,}/g) || []).length) % 2) inRaw = !inRaw;
      out.push(line);
      continue;
    }
    // The statement may continue over several lines while parentheses are open.
    const stmt = [line];
    let depth = parenDelta(line);
    while (depth > 0 && i + 1 < lines.length) {
      stmt.push(lines[++i]);
      depth += parenDelta(lines[i]);
    }
    run.push({ group: importGroup(m[1]), lines: stmt });
  }
  flush();
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// Package changelogs
// ---------------------------------------------------------------------------
// The Typst Universe index is read by the page itself (packages.typst.org
// allows it). Only the changelog probes run here, because they need access to
// raw.githubusercontent.com.
const CHANGELOG_NAMES = ["CHANGELOG.md", "changelog.md", "Changelog.md", "CHANGES.md", "HISTORY.md"];

async function urlExists(url) {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

/** First URL (in priority order) whose probe succeeds, or null. */
async function firstExisting(candidates) {
  const found = await Promise.all(candidates.map((c) => urlExists(c.probe)));
  const i = found.indexOf(true);
  return i === -1 ? null : candidates[i].url;
}

/**
 * A changelog file published with a @preview package version: first in
 * typst/packages, then in the author's GitHub repository.
 * @param {{name: string, version: string, repository: string | null}} args
 * @returns {Promise<{url: string, kind: "changelog"} | null>}
 */
async function changelogLink({ name, version, repository }) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) throw new Error("invalid package name");
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error("invalid version");
  const candidates = [];
  const pkgDir = `packages/preview/${name}/${version}`;
  for (const f of CHANGELOG_NAMES) {
    candidates.push({
      probe: `https://raw.githubusercontent.com/typst/packages/main/${pkgDir}/${f}`,
      url: `https://github.com/typst/packages/blob/main/${pkgDir}/${f}`,
    });
  }
  const gh =
    typeof repository === "string" && repository.length < 300
      ? repository.match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?(?:\/tree\/([^/]+)((?:\/[^/#?]+)*))?\/?$/)
      : null;
  if (gh) {
    const [, owner, repo, ref = "HEAD", sub = ""] = gh;
    for (const f of CHANGELOG_NAMES) {
      candidates.push({
        probe: `https://raw.githubusercontent.com/${owner}/${repo}/${ref}${sub}/${f}`,
        url: `https://github.com/${owner}/${repo}/blob/${ref}${sub}/${f}`,
      });
    }
  }
  const url = await firstExisting(candidates);
  return url ? { url, kind: "changelog" } : null;
}

const MAX_TREE_TEXT = 400_000;

/**
 * Typst syntax tree of `text` (typstyle's parse(): the parser's own debug
 * dump), to colour code the compiler cannot highlight (files of packages).
 */
async function syntaxTree({ text }) {
  if (typeof text !== "string" || text.length > MAX_TREE_TEXT) throw new Error("text too long");
  await initTypstyle();
  return typstyle.parse(text);
}

const handlers = { format, changelogLink, syntaxTree };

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
