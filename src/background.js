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
// Package updates (Typst Universe)
// ---------------------------------------------------------------------------
const INDEX_URL = "https://packages.typst.org/preview/index.json";
const INDEX_TTL_MS = 10 * 60 * 1000;
const CHANGELOG_NAMES = ["CHANGELOG.md", "changelog.md", "Changelog.md", "CHANGES.md", "HISTORY.md"];

let indexCache = null; // { at, byName: Map<name, entry[]> }

async function loadIndex() {
  if (indexCache && Date.now() - indexCache.at < INDEX_TTL_MS) return indexCache.byName;
  const res = await fetch(INDEX_URL, { cache: "no-cache" });
  if (!res.ok) throw new Error(`could not download the package index (HTTP ${res.status})`);
  const list = await res.json();
  const byName = new Map();
  for (const p of list) {
    if (!byName.has(p.name)) byName.set(p.name, []);
    byName.get(p.name).push(p);
  }
  indexCache = { at: Date.now(), byName };
  return byName;
}

/** Compares x.y.z versions numerically. */
function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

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
 * Best link to read what changed: a changelog file published with the package,
 * else one in the author's GitHub repository, else the repository, else the
 * Universe page.
 */
async function changelogLink(entry) {
  const candidates = [];
  const pkgDir = `packages/preview/${entry.name}/${entry.version}`;
  for (const f of CHANGELOG_NAMES) {
    candidates.push({
      probe: `https://raw.githubusercontent.com/typst/packages/main/${pkgDir}/${f}`,
      url: `https://github.com/typst/packages/blob/main/${pkgDir}/${f}`,
    });
  }
  const gh = entry.repository?.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?(?:\/tree\/([^/]+)((?:\/[^/#?]+)*))?\/?$/,
  );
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
  if (url) return { url, kind: "changelog" };
  if (entry.repository) return { url: entry.repository, kind: "repository" };
  return { url: `https://typst.app/universe/package/${entry.name}`, kind: "universe" };
}

/**
 * @param {{packages: {name: string, version: string}[]}} args
 * @returns {Promise<object[]>} one report row per input package
 */
async function checkPackages({ packages }) {
  if (!Array.isArray(packages)) throw new Error("invalid package list");
  const byName = await loadIndex();
  return Promise.all(
    packages.map(async ({ name, version }) => {
      const versions = byName.get(name);
      if (!versions?.length) return { name, version, found: false };
      const latest = versions.reduce((a, b) => (compareVersions(a.version, b.version) >= 0 ? a : b));
      const outdated = compareVersions(latest.version, version) > 0;
      return {
        name,
        version,
        found: true,
        known: versions.some((v) => v.version === version),
        latest: latest.version,
        outdated,
        compiler: latest.compiler ?? null,
        updatedAt: latest.updatedAt ?? null,
        universe: `https://typst.app/universe/package/${name}`,
        changelog: outdated ? await changelogLink(latest) : null,
      };
    }),
  );
}

/** Every published version of a @preview package: {version, updatedAt, compiler}[]. */
async function packageVersions({ name }) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) throw new Error("invalid package name");
  const byName = await loadIndex();
  return (byName.get(name) ?? []).map(({ version, updatedAt, compiler }) => ({
    version,
    updatedAt: updatedAt ?? null,
    compiler: compiler ?? null,
  }));
}

const handlers = { format, checkPackages, packageVersions };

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
