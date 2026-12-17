// Page-world script for typst.app.
// Runs in the page's JS world so it can reach the CodeMirror 6 EditorView
// (exposed as `.cm-content`.cmView.view). It adds entries to the app's menus
// and talks to the extension through src/content/bridge.js.
(() => {
  if (window.__typstExtLoaded) return;
  window.__typstExtLoaded = true;

  const ATTR = "data-typstext"; // marks every node this extension inserts

  // ---------------------------------------------------------------------------
  // Bridge to the extension (service worker)
  // ---------------------------------------------------------------------------
  let seq = 0;
  const pending = new Map();

  document.addEventListener("typstext:response", (ev) => {
    let res;
    try {
      res = JSON.parse(ev.detail);
    } catch {
      return;
    }
    const p = pending.get(res.id);
    if (!p) return;
    pending.delete(res.id);
    if (res.ok) p.resolve(res.result);
    else p.reject(new Error(res.error || "Unknown error"));
  });

  function callExtension(op, args, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const id = `${Date.now()}-${++seq}`;
      pending.set(id, { resolve, reject });
      document.dispatchEvent(
        new CustomEvent("typstext:request", { detail: JSON.stringify({ id, op, args }) }),
      );
      setTimeout(() => {
        if (pending.delete(id)) reject(new Error("The extension is not responding (reload the page?)"));
      }, timeoutMs);
    });
  }

  // ---------------------------------------------------------------------------
  // Editor helpers (CodeMirror 6)
  // ---------------------------------------------------------------------------
  let lastView = null;

  function viewFrom(el) {
    const content = el?.closest?.(".cm-editor")?.querySelector(".cm-content");
    return content?.cmView?.view ?? null;
  }

  document.addEventListener(
    "focusin",
    (e) => {
      const v = viewFrom(e.target);
      if (v) lastView = v;
    },
    true,
  );

  /** The EditorView of the open document (last focused, else first visible). */
  function getEditorView() {
    if (lastView?.dom?.isConnected) return lastView;
    for (const c of document.querySelectorAll(".cm-editor .cm-content")) {
      const v = c.cmView?.view;
      if (v && c.offsetParent !== null) return (lastView = v);
    }
    return null;
  }

  /** Name of the file open in the editor, from the breadcrumb (null if unknown). */
  function currentFileName() {
    const els = document.querySelectorAll('header [class*="_isFile_"]');
    const name = els.length ? els[els.length - 1].textContent.trim() : "";
    return name || null;
  }

  function isTypstFile() {
    const name = currentFileName();
    return name === null || /\.typ$/i.test(name);
  }

  const isHighSurrogate = (c) => c >= 0xd800 && c <= 0xdbff;
  const isLowSurrogate = (c) => c >= 0xdc00 && c <= 0xdfff;

  /**
   * Replaces doc[from, to) with `insert`, dispatching only the part that really
   * changes so cursors, collaborators and undo history are disturbed as little
   * as possible. Returns false if nothing changed.
   */
  function replaceRange(view, from, to, insert, { select = false } = {}) {
    const old = view.state.sliceDoc(from, to);
    if (old === insert) return false;

    const max = Math.min(old.length, insert.length);
    let pre = 0;
    while (pre < max && old.charCodeAt(pre) === insert.charCodeAt(pre)) pre++;
    if (pre > 0 && isHighSurrogate(old.charCodeAt(pre - 1))) pre--;

    let suf = 0;
    while (
      suf < max - pre &&
      old.charCodeAt(old.length - 1 - suf) === insert.charCodeAt(insert.length - 1 - suf)
    )
      suf++;
    if (suf > 0 && isLowSurrogate(old.charCodeAt(old.length - suf))) suf--;

    const spec = {
      changes: { from: from + pre, to: to - suf, insert: insert.slice(pre, insert.length - suf) },
      userEvent: "input.format",
      scrollIntoView: true,
    };
    if (select) spec.selection = { anchor: from, head: from + insert.length };
    view.dispatch(spec);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Toasts
  // ---------------------------------------------------------------------------
  function toast(message, kind = "info", ms = 3500) {
    let box = document.querySelector(`[${ATTR}="toasts"]`);
    if (!box) {
      box = document.createElement("div");
      box.setAttribute(ATTR, "toasts");
      Object.assign(box.style, {
        position: "fixed",
        left: "50%",
        bottom: "24px",
        transform: "translateX(-50%)",
        zIndex: "2147483647",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        alignItems: "center",
        pointerEvents: "none",
      });
      document.body.appendChild(box);
    }
    const colors = { info: "#3a3a46", success: "#1f6f43", error: "#9b2c2c" };
    const el = document.createElement("div");
    el.textContent = message;
    el.setAttribute("role", kind === "error" ? "alert" : "status");
    Object.assign(el.style, {
      background: colors[kind] || colors.info,
      color: "#fff",
      font: "13px/1.4 system-ui, sans-serif",
      padding: "8px 14px",
      borderRadius: "6px",
      boxShadow: "0 4px 16px rgba(0,0,0,.3)",
      maxWidth: "70vw",
      whiteSpace: "pre-wrap",
    });
    box.appendChild(el);
    if (ms > 0) setTimeout(() => el.remove(), ms);
    return el;
  }

  // ---------------------------------------------------------------------------
  // Context menus (Typst's look)
  // ---------------------------------------------------------------------------
  // Typst's menus are React components we cannot open with our own entries, so
  // this draws one of its own with the same measures and Typst's colour
  // variables (copied from its _contextMenu_ and _item_ rules): it follows the
  // light and dark themes. Entries:
  //   { label, keybind?, hint?, disabled?, checked?, run?, submenu?: [entries],
  //     keepFocus? (the action moves the focus itself, e.g. opens a dialog) }
  //   { separator: true }   { heading: "Math" }   { element: () => HTMLElement }
  // Keyboard: arrows, Enter/Space, Escape; Left/Right for submenus.

  const CTX = `${ATTR}-ctx`;
  const CTX_CSS = `
.${CTX} {
  position: fixed;
  z-index: 2147483000;
  box-sizing: border-box;
  min-width: 172px;
  max-width: 340px;
  max-height: calc(100vh - 16px);
  overflow-y: auto;
  scrollbar-width: none;
  padding: 4px 0;
  background: var(--layer-1, #fff);
  color: var(--text-primary, #19181f);
  border: var(--border-panel, 1px solid #d6d7de);
  border-radius: 4px;
  box-shadow: var(--effect-shadow-menu, 0 4px 16px rgba(0, 0, 0, 0.15));
  font-family: Inter, system-ui, sans-serif;
  font-size: 13px;
  line-height: normal;
  outline: none;
}
.${CTX}::-webkit-scrollbar { display: none; }
.${CTX} [role="menuitem"], .${CTX} [role="menuitemcheckbox"] {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) minmax(12px, auto);
  align-items: center;
  gap: 4px;
  padding: 6px 8px 6px 4px;
  user-select: none;
  cursor: default;
  outline: none;
  white-space: nowrap;
}
.${CTX} [data-active] { background: var(--action-secondary-hover, #eff0f3); }
.${CTX} [aria-disabled="true"] { color: var(--text-disabled, #19181f80); }
.${CTX} .${CTX}-tick { grid-column: 1; justify-self: center; }
.${CTX} .${CTX}-label { grid-column: 2; overflow: hidden; text-overflow: ellipsis; }
.${CTX} .${CTX}-key { grid-column: 3; justify-self: end; margin-inline-start: 8px; color: var(--text-secondary, #565565); }
.${CTX} [aria-disabled="true"] .${CTX}-key { color: inherit; }
.${CTX} .${CTX}-heading {
  padding: 6px 12px 4px 24px;
  color: var(--text-secondary, #565565);
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  user-select: none;
}
.${CTX} hr { border: 0; border-top: 1px solid var(--layer-2-80, #eff0f3cc); height: 0; margin: 4px 0; }
`;
  {
    const style = document.createElement("style");
    style.id = `${CTX}-css`;
    style.textContent = CTX_CSS;
    document.head.appendChild(style);
  }

  const TICK_SVG =
    '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2 6.5 4.6 9 10 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHEVRON_SVG =
    '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m4.5 2.5 3.5 3.5-3.5 3.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /** Open menus, outermost first (submenus follow their parent). */
  const ctxStack = [];
  let ctxOnClose = null;

  function closeContextMenus({ restoreFocus = true } = {}) {
    if (!ctxStack.length) return;
    for (const m of ctxStack.splice(0)) m.el.remove();
    const done = ctxOnClose;
    ctxOnClose = null;
    done?.({ restoreFocus });
  }

  function closeSubmenusOf(level) {
    while (ctxStack.length > level + 1) ctxStack.pop().el.remove();
  }

  /** Places a menu at (x, y), flipped or moved so it stays inside the window. */
  function placeMenu(el, x, y, flipX = null) {
    const pad = 8;
    const r = el.getBoundingClientRect();
    let left = x;
    if (left + r.width > innerWidth - pad) left = flipX !== null ? flipX - r.width : innerWidth - pad - r.width;
    let top = y;
    if (top + r.height > innerHeight - pad) top = Math.max(pad, innerHeight - pad - r.height);
    el.style.left = `${Math.max(pad, left)}px`;
    el.style.top = `${Math.max(pad, top)}px`;
  }

  /**
   * Opens a menu at (x, y). `onClose({restoreFocus})` runs once when every
   * menu closes (after an action, Escape, a click elsewhere…).
   */
  function openContextMenu(x, y, entries, { onClose = null, label = "Context menu" } = {}) {
    closeContextMenus({ restoreFocus: false });
    ctxOnClose = onClose;
    const menu = buildMenu(entries, 0, label);
    placeMenu(menu.el, x, y);
    menu.el.focus({ preventScroll: true });
    return menu;
  }

  function buildMenu(entries, level, label) {
    const el = document.createElement("div");
    el.className = CTX;
    el.setAttribute(ATTR, "context-menu");
    el.setAttribute("role", "menu");
    el.setAttribute("aria-label", label);
    el.tabIndex = -1;
    const menu = { el, items: [], active: -1, level };

    const setActive = (i, { scroll = true } = {}) => {
      menu.items[menu.active]?.el.removeAttribute("data-active");
      menu.active = i;
      const it = menu.items[i];
      if (!it) return;
      it.el.setAttribute("data-active", "");
      if (scroll) it.el.scrollIntoView({ block: "nearest" });
    };
    menu.setActive = setActive;

    const openSub = (it, focus) => {
      closeSubmenusOf(level);
      const r = it.el.getBoundingClientRect();
      const sub = buildMenu(it.entry.submenu, level + 1, it.entry.label);
      placeMenu(sub.el, r.right - 2, r.top - 5, r.left + 2);
      if (focus) {
        sub.el.focus({ preventScroll: true });
        sub.setActive(sub.items.findIndex((x) => !x.disabled));
      }
    };

    const activate = (it) => {
      if (it.disabled) return;
      if (it.entry.submenu) return openSub(it, true);
      closeContextMenus({ restoreFocus: !it.entry.keepFocus });
      try {
        it.entry.run?.();
      } catch (err) {
        toast(String(err?.message ?? err), "error");
      }
    };

    for (const entry of entries) {
      if (!entry) continue;
      if (entry.separator) {
        // No separator at the top, at the bottom or twice in a row.
        if (el.lastElementChild && el.lastElementChild.tagName !== "HR") el.appendChild(document.createElement("hr"));
        continue;
      }
      if (entry.heading) {
        const hd = document.createElement("div");
        hd.className = `${CTX}-heading`;
        hd.setAttribute("role", "presentation");
        hd.textContent = entry.heading;
        el.appendChild(hd);
        continue;
      }
      if (entry.element) {
        el.appendChild(entry.element());
        continue;
      }
      const row = document.createElement("div");
      const disabled = !!entry.disabled;
      row.setAttribute("role", entry.checked !== undefined ? "menuitemcheckbox" : "menuitem");
      if (entry.checked !== undefined) row.setAttribute("aria-checked", String(!!entry.checked));
      row.setAttribute("aria-disabled", String(disabled));
      if (entry.submenu) row.setAttribute("aria-haspopup", "menu");
      if (entry.hint) row.title = entry.hint;
      row.innerHTML = `<span class="${CTX}-tick">${entry.checked ? TICK_SVG : ""}</span><span class="${CTX}-label"></span><span class="${CTX}-key"></span>`;
      row.children[1].textContent = entry.label;
      if (entry.submenu) row.children[2].innerHTML = CHEVRON_SVG;
      else if (entry.keybind) row.children[2].textContent = entry.keybind;
      const it = { el: row, entry, disabled };
      const index = menu.items.push(it) - 1;
      row.addEventListener("mouseenter", () => {
        setActive(index, { scroll: false });
        if (entry.submenu && !disabled) openSub(it, false);
        else closeSubmenusOf(level);
      });
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        activate(it);
      });
      el.appendChild(row);
    }
    while (el.lastElementChild?.tagName === "HR") el.lastElementChild.remove();

    // Leaving the menu unlights its entry, except the one whose submenu is open.
    el.addEventListener("mouseleave", () => {
      if (ctxStack.length === level + 1) setActive(-1, { scroll: false });
    });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("keydown", (e) => {
      const step = (d) => {
        const n = menu.items.length;
        for (let k = 1; k <= n; k++) {
          const i = (((menu.active < 0 && d < 0 ? 0 : menu.active) + d * k) % n + n) % n;
          if (!menu.items[i].disabled) return setActive(i);
        }
      };
      const it = menu.items[menu.active];
      if (e.key === "ArrowDown") step(1);
      else if (e.key === "ArrowUp") step(-1);
      else if (e.key === "Home") (menu.active = -1), step(1);
      else if (e.key === "End") (menu.active = 0), step(-1);
      else if ((e.key === "Enter" || e.key === " ") && it) activate(it);
      else if (e.key === "ArrowRight" && it?.entry.submenu && !it.disabled) openSub(it, true);
      else if (e.key === "ArrowLeft" && level > 0) {
        closeSubmenusOf(level - 1);
        ctxStack[level - 1]?.el.focus({ preventScroll: true });
      } else if (e.key === "Escape") {
        if (level > 0) {
          closeSubmenusOf(level - 1);
          ctxStack[level - 1]?.el.focus({ preventScroll: true });
        } else closeContextMenus();
      } else if (e.key === "Tab") closeContextMenus();
      else return;
      e.preventDefault();
      e.stopPropagation();
    });

    document.body.appendChild(el);
    ctxStack.push(menu);
    return menu;
  }

  // A press anywhere else, a scroll outside the menu, a resize or leaving the
  // window closes the menus, as Typst's own do.
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (ctxStack.length && !ctxStack.some((m) => m.el.contains(e.target))) closeContextMenus({ restoreFocus: false });
    },
    true,
  );
  document.addEventListener(
    "scroll",
    (e) => {
      if (ctxStack.length && !ctxStack.some((m) => m.el.contains(e.target))) closeContextMenus({ restoreFocus: false });
    },
    true,
  );
  addEventListener("resize", () => closeContextMenus({ restoreFocus: false }));
  addEventListener("blur", () => closeContextMenus({ restoreFocus: false }));

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------
  let formatting = false;

  async function formatAction() {
    if (formatting) return;
    const view = getEditorView();
    if (!view) return toast("No document is open in the editor.", "error");
    if (view.state.readOnly) return toast("The document is read-only.", "error");
    if (!isTypstFile()) return toast(`Only .typ files can be formatted (${currentFileName()}).`, "error");

    const doc = view.state.doc;
    const text = doc.toString();
    const { from, to } = view.state.selection.main;
    const hasSelection = from < to;

    formatting = true;
    const busy = toast("Formatting…", "info", 0);
    try {
      const res = await callExtension("format", { text, from, to });
      if (view.state.doc !== doc) {
        throw new Error("the document changed while it was being formatted; please try again.");
      }
      const changed = replaceRange(view, res.start, res.end, res.text, { select: hasSelection });
      toast(
        !changed
          ? "The code was already formatted."
          : hasSelection
            ? "Selection formatted."
            : "Document formatted.",
        "success",
      );
    } catch (err) {
      toast(`Could not format: ${err.message}`, "error", 6000);
    } finally {
      busy.remove();
      formatting = false;
      view.focus();
    }
  }

  // ---------------------------------------------------------------------------
  // Package updates
  // ---------------------------------------------------------------------------
  // Matches the string literal of a package import: "@preview/name:1.2.3" or
  // "@local/name:1.2.3" (the user's own packages stored in typst.app).
  const PACKAGE_RE = /"@(preview|local)\/([a-z0-9][a-z0-9_-]*):(\d+\.\d+\.\d+)"/g;
  const pkgKey = (p) => `${p.namespace}/${p.name}:${p.version}`;

  /** Distinct {namespace, name, version} imports, in document order. */
  function findPackages(text) {
    const seen = new Map();
    for (const m of text.matchAll(PACKAGE_RE)) {
      const p = { namespace: m[1], name: m[2], version: m[3], count: 1 };
      const key = pkgKey(p);
      if (seen.has(key)) seen.get(key).count++;
      else seen.set(key, p);
    }
    return [...seen.values()];
  }

  /** Rewrites the version of every import of the given packages. Returns how many imports changed. */
  function applyPackageUpdates(view, updates) {
    const text = view.state.doc.toString();
    const target = new Map(updates.map((u) => [pkgKey(u), u.latest]));
    const changes = [];
    for (const m of text.matchAll(PACKAGE_RE)) {
      const latest = target.get(`${m[1]}/${m[2]}:${m[3]}`);
      if (!latest) continue;
      const from = m.index + m[0].length - 1 - m[3].length; // start of the version
      changes.push({ from, to: from + m[3].length, insert: latest });
    }
    if (changes.length) view.dispatch({ changes, userEvent: "input.update-packages" });
    return changes.length;
  }

  function compareVersions(a, b) {
    const pa = a.split(".").map(Number);
    const pb = b.split(".").map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d;
    }
    return 0;
  }

  // @local packages live in typst.app's own API. The editor asks for them with
  // the project id as `context`, authenticated by the session cookie, so this
  // runs in the page rather than in the extension.
  const LOCAL_API = "https://api.typst.app/v1/package/local";

  function currentProjectId() {
    return location.pathname.match(/\/project\/([A-Za-z0-9_-]+)/)?.[1] ?? null;
  }

  async function checkLocalPackages(packages) {
    const projectId = currentProjectId();
    if (!projectId) throw new Error("could not identify the project");
    const res = await fetch(`${LOCAL_API}/index.json?context=${encodeURIComponent(projectId)}`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error(`could not read your package list (HTTP ${res.status})`);
    const index = await res.json();
    return packages.map(({ name, version }) => {
      const versions = index.filter((p) => p.name === name);
      if (!versions.length) return { name, version, found: false };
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
        // A local package has no public page: its changelog, if any, is read
        // from the package archive when the user asks for it.
        changelog: outdated ? { kind: "archive" } : null,
        projectId,
      };
    });
  }

  // @preview packages: the public Typst Universe index. It is fetched from the
  // page, as the app itself does (packages.typst.org allows it), so the
  // extension needs no access to that host. Kept for 10 minutes.
  const PREVIEW_INDEX = "https://packages.typst.org/preview/index.json";
  const PREVIEW_INDEX_TTL_MS = 10 * 60 * 1000;
  let previewIndex = null; // {at, byName: Promise<Map<name, entry[]>>}

  function loadPreviewIndex() {
    if (previewIndex && Date.now() - previewIndex.at < PREVIEW_INDEX_TTL_MS) return previewIndex.byName;
    const byName = fetch(PREVIEW_INDEX, { cache: "no-cache", credentials: "omit" }).then(async (res) => {
      if (!res.ok) throw new Error(`could not download the package index (HTTP ${res.status})`);
      const list = await res.json();
      if (!Array.isArray(list)) throw new Error("unexpected package index");
      const map = new Map();
      for (const p of list) {
        if (typeof p?.name !== "string" || typeof p.version !== "string") continue;
        if (!map.has(p.name)) map.set(p.name, []);
        map.get(p.name).push(p);
      }
      return map;
    });
    previewIndex = { at: Date.now(), byName };
    byName.catch(() => {
      if (previewIndex?.byName === byName) previewIndex = null;
    });
    return byName;
  }

  const httpUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);

  /**
   * Best link to read what changed in a @preview version. The extension's
   * service worker probes raw.githubusercontent.com for a changelog file; if
   * it cannot, the repository or the Universe page.
   */
  async function previewChangelog(entry) {
    const repository = httpUrl(entry.repository);
    try {
      const found = await callExtension("changelogLink", { name: entry.name, version: entry.version, repository }, 30000);
      if (found?.kind === "changelog" && httpUrl(found.url)) return found;
    } catch {
      // falls back to the links below
    }
    if (repository) return { url: repository, kind: "repository" };
    return { url: `https://typst.app/universe/package/${entry.name}`, kind: "universe" };
  }

  async function checkPreviewPackages(packages) {
    const byName = await loadPreviewIndex();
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
          changelog: outdated ? await previewChangelog(latest) : null,
        };
      }),
    );
  }

  /** Regular files of a .tar.gz response: {path, data: Uint8Array}[]. */
  async function readTarGz(response) {
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    const dec = new TextDecoder();
    const str = (a, b) => dec.decode(buf.subarray(a, b)).replace(/\0.*$/s, "");
    const files = [];
    let nextName = null; // from a GNU long-name or pax header, for the next entry
    for (let off = 0; off + 512 <= buf.length; ) {
      if (buf[off] === 0) break; // end-of-archive marker
      const size = parseInt(str(off + 124, off + 136).trim() || "0", 8);
      const type = String.fromCharCode(buf[off + 156] || 48);
      const posix = str(off + 257, off + 263) === "ustar"; // only POSIX headers have a name prefix
      const prefix = posix ? str(off + 345, off + 500) : "";
      const name = nextName ?? (prefix ? `${prefix}/` : "") + str(off, off + 100);
      const data = buf.subarray(off + 512, off + 512 + size);
      if (type === "L") nextName = dec.decode(data).replace(/\0.*$/s, "");
      else if (type === "x") nextName = dec.decode(data).match(/(?:^|\n)\d+ path=([^\n]*)\n/)?.[1] ?? null;
      else {
        nextName = null;
        if (type === "0" || type === "\0") files.push({ path: name.replace(/^\.\//, ""), data: data.slice() });
      }
      off += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
  }

  // --- Package versions -------------------------------------------------------
  // Every published version of a package can be downloaded: @preview ones from
  // packages.typst.org, @local ones from typst.app's API (with the session).
  // From the package report you can list them, compare any two, switch the
  // document to one, download one as a ZIP and load a @local one into the project.

  const PREVIEW_ARCHIVES = "https://packages.typst.org/preview";
  const VERSION_RE = /^\d+\.\d+\.\d+$/;

  /** Published versions of a package, newest first: {version, updatedAt, compiler}[]. */
  async function listVersions(namespace, name) {
    let entries;
    if (namespace === "local") {
      const projectId = currentProjectId();
      if (!projectId) throw new Error("could not identify the project");
      const res = await fetch(`${LOCAL_API}/index.json?context=${encodeURIComponent(projectId)}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`could not read your package list (HTTP ${res.status})`);
      entries = (await res.json()).filter((p) => p.name === name);
    } else {
      entries = (await loadPreviewIndex()).get(name) ?? [];
    }
    return entries
      .filter((e) => VERSION_RE.test(e.version))
      .map((e) => ({ version: e.version, updatedAt: e.updatedAt ?? null, compiler: e.compiler ?? null }))
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  const archiveCache = new Map(); // url → Promise<{path, data}[]>, the last few used

  /** Files of one published version of a package. */
  function packageFiles(namespace, name, version) {
    const url =
      namespace === "local"
        ? `${LOCAL_API}/${name}-${version}.tar.gz?context=${encodeURIComponent(currentProjectId() ?? "")}`
        : `${PREVIEW_ARCHIVES}/${name}-${version}.tar.gz`;
    if (!archiveCache.has(url)) {
      const files = fetch(url, { credentials: namespace === "local" ? "include" : "omit" }).then((res) => {
        if (!res.ok) throw new Error(`could not download ${name} ${version} (HTTP ${res.status})`);
        return readTarGz(res);
      });
      files.catch(() => archiveCache.delete(url));
      archiveCache.set(url, files);
      if (archiveCache.size > 8) archiveCache.delete(archiveCache.keys().next().value);
    }
    return archiveCache.get(url);
  }

  const CHANGELOG_FILE_RE = /(^|\/)(changelog|changes|history)(\.(md|txt|typ))?$/i;

  /** Opens the changelog contained in a @local package archive in a new tab. */
  async function openLocalChangelog(row) {
    const win = window.open("about:blank", "_blank"); // opened now so it is not blocked as a pop-up
    try {
      const files = (await packageFiles("local", row.name, row.latest)).filter((f) => CHANGELOG_FILE_RE.test(f.path));
      files.sort((a, b) => a.path.split("/").length - b.path.split("/").length);
      if (!files.length) {
        win?.close();
        return toast(`${row.name} ${row.latest} does not include a CHANGELOG file.`, "info", 5000);
      }
      const blob = new Blob([files[0].data], { type: "text/plain;charset=utf-8" });
      if (win) win.location.href = URL.createObjectURL(blob);
    } catch (err) {
      win?.close();
      toast(`Could not read the package: ${err.message}`, "error", 6000);
    }
  }

  /** The text of a file, or null if it looks binary. */
  function asText(data) {
    if (data.includes(0)) return null;
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
      return null;
    }
  }

  const splitLines = (text) => (text ? text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n") : []);

  /**
   * Line diff (Myers). Returns [{t: " " | "-" | "+", line}] or null when the
   * files differ in more than `maxEdits` lines.
   */
  function diffLines(a, b, maxEdits = 2000) {
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let endA = a.length;
    let endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
      endA--;
      endB--;
    }
    const A = a.slice(start, endA);
    const B = b.slice(start, endB);
    const N = A.length;
    const M = B.length;
    const off = N + M + 1;
    const v = new Int32Array(2 * (N + M) + 3);
    const trace = []; // trace[d]: v[-d-1 .. d+1] before step d
    let done = N === 0 && M === 0;
    for (let d = 0; !done; d++) {
      if (d > maxEdits) return null;
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < N && y < M && A[x] === B[y]) {
          x++;
          y++;
        }
        v[off + k] = x;
        if (x >= N && y >= M) {
          done = true;
          break;
        }
      }
    }
    const middle = [];
    let x = N;
    let y = M;
    for (let d = trace.length - 1; d >= 0; d--) {
      const t = trace[d];
      const at = (k) => t[k + d + 1];
      const k = x - y;
      const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
      const prevX = d === 0 ? 0 : at(prevK);
      const prevY = d === 0 ? 0 : prevX - prevK;
      while (x > prevX && y > prevY) {
        x--;
        y--;
        middle.push({ t: " ", line: A[x] });
      }
      if (d > 0) {
        if (x === prevX) middle.push({ t: "+", line: B[--y] });
        else middle.push({ t: "-", line: A[--x] });
      }
    }
    middle.reverse();
    return [
      ...a.slice(0, start).map((line) => ({ t: " ", line })),
      ...middle,
      ...a.slice(endA).map((line) => ({ t: " ", line })),
    ];
  }

  const sameBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  /** Files that differ between two versions, with their line diffs. */
  function comparePackages(oldFiles, newFiles) {
    const before = new Map(oldFiles.map((f) => [f.path, f.data]));
    const after = new Map(newFiles.map((f) => [f.path, f.data]));
    const out = [];
    for (const path of [...new Set([...before.keys(), ...after.keys()])].sort()) {
      const a = before.get(path);
      const b = after.get(path);
      if (a && b && sameBytes(a, b)) continue;
      const status = !a ? "added" : !b ? "removed" : "modified";
      const ta = a ? asText(a) : "";
      const tb = b ? asText(b) : "";
      if (ta === null || tb === null) {
        out.push({ path, status, binary: true, sizes: [a?.length ?? 0, b?.length ?? 0] });
        continue;
      }
      const ops = diffLines(splitLines(ta), splitLines(tb));
      const adds = ops?.filter((o) => o.t === "+").length ?? 0;
      const dels = ops?.filter((o) => o.t === "-").length ?? 0;
      // Same lines, different bytes: only line endings or the final newline changed.
      out.push({ path, status, ops, adds, dels, eolOnly: Boolean(ops) && !adds && !dels });
    }
    return out;
  }

  // Minimal ZIP writer (stored entries, UTF-8 names), so a version downloads in
  // the same format as Typst's backups and can be uploaded again with Upload ZIP.
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(data) {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** ZIP Blob from {path, data: Uint8Array}[]. */
  function makeZip(files) {
    const enc = new TextEncoder();
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.path);
      const crc = crc32(f.data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true); // UTF-8 names
      lh.setUint16(10, time, true);
      lh.setUint16(12, date, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, f.data.length, true);
      lh.setUint32(22, f.data.length, true);
      lh.setUint16(26, name.length, true);
      locals.push(lh, name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(12, time, true);
      ch.setUint16(14, date, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, f.data.length, true);
      ch.setUint32(24, f.data.length, true);
      ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      centrals.push(ch, name);
      offset += 30 + name.length + f.data.length;
    }
    const centralSize = centrals.reduce((n, p) => n + p.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...locals, ...centrals, end], { type: "application/zip" });
  }

  function isDarkUi() {
    for (const el of [document.body, document.documentElement]) {
      const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (m && (m.length < 4 || Number(m[3]) > 0)) {
        const [r, g, b] = m.map(Number);
        return 0.299 * r + 0.587 * g + 0.114 * b < 128;
      }
    }
    return matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "style") Object.assign(el.style, v);
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }

  /** Dialog colours matching Typst's light or dark theme. */
  function uiColors() {
    return isDarkUi()
      ? { bg: "#24242c", fg: "#e8e8ee", muted: "#9a9aa8", line: "#3a3a46", head: "#2d2d37", accent: "#5aa0ff", ok: "#5cc98a", warn: "#e0a84a", add: "rgba(46,160,67,.22)", del: "rgba(248,81,73,.22)" }
      : { bg: "#ffffff", fg: "#1d1d24", muted: "#6b6b78", line: "#e3e3ea", head: "#f5f5f8", accent: "#1d63d8", ok: "#1f8a50", warn: "#b0700c", add: "rgba(46,160,67,.15)", del: "rgba(248,81,73,.15)" };
  }

  function makeButton(c, text, primary, onclick) {
    return h(
      "button",
      {
        type: "button",
        onclick,
        style: {
          font: "inherit",
          padding: "7px 14px",
          borderRadius: "6px",
          cursor: "pointer",
          border: `1px solid ${primary ? c.accent : c.line}`,
          background: primary ? c.accent : "transparent",
          color: primary ? "#fff" : c.fg,
        },
      },
      text,
    );
  }

  /** Empty modal dialog over the page. Returns {dialog, close, c}. */
  function openModal({ id, label, width = "760px", onClose }) {
    document.querySelector(`[${ATTR}="${id}"]`)?.remove();
    const c = uiColors();
    const dialog = h("div", {
      role: "dialog",
      "aria-modal": "true",
      "aria-label": label,
      tabIndex: -1,
      style: {
        background: c.bg,
        color: c.fg,
        font: "14px/1.45 system-ui, sans-serif",
        borderRadius: "10px",
        boxShadow: "0 12px 40px rgba(0,0,0,.35)",
        width: `min(${width}, 94vw)`,
        maxHeight: "88vh",
        display: "flex",
        flexDirection: "column",
        outline: "none",
      },
    });
    const close = () => {
      overlay.remove();
      onClose?.();
    };
    const overlay = h(
      "div",
      {
        [ATTR]: id,
        style: {
          position: "fixed",
          inset: "0",
          zIndex: "2147483646",
          background: "rgba(0,0,0,.45)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        },
        onmousedown: (e) => {
          if (e.target === overlay) close();
        },
        onkeydown: (e) => {
          e.stopPropagation();
          if (e.key === "Escape") close();
        },
      },
      dialog,
    );
    document.body.appendChild(overlay);
    dialog.focus();
    return { dialog, close, c };
  }

  function showPackageReport(view, rows) {
    document.querySelector(`[${ATTR}="packages-dialog"]`)?.remove();
    const c = uiColors();

    const cell = { padding: "8px 10px", borderBottom: `1px solid ${c.line}`, textAlign: "left", verticalAlign: "top" };
    const link = (href, text) =>
      h("a", { href, target: "_blank", rel: "noopener noreferrer", style: { color: c.accent } }, text);

    const checkboxes = [];
    const bodyRows = rows.map((r) => {
      let check;
      if (r.outdated) {
        check = h("input", { type: "checkbox", checked: true, title: `Update ${r.name}` });
        check.addEventListener("change", refresh);
        checkboxes.push({ check, row: r });
      } else if (r.found) {
        check = h("span", { title: "Up to date", style: { color: c.ok, fontWeight: "bold" } }, "✓");
      } else {
        check = h("span", { title: r.error ? "Error" : "Not found", style: { color: c.warn } }, "?");
      }

      const latest = r.error
        ? h("span", { style: { color: c.warn } }, `Could not check: ${r.error}`)
        : !r.found
        ? h("span", { style: { color: c.warn } }, r.namespace === "local" ? "Not among your packages" : "Not in Typst Universe")
        : r.outdated
          ? h(
              "span",
              {},
              h("strong", {}, r.latest),
              r.updatedAt && h("span", { style: { color: c.muted } }, ` · ${new Date(r.updatedAt * 1000).toLocaleDateString("en", { dateStyle: "medium" })}`),
              r.compiler && h("div", { style: { color: c.muted, fontSize: "12px" } }, `requires Typst ≥ ${r.compiler}`),
            )
          : h("span", { style: { color: c.ok } }, "Up to date");

      let changelog = "—";
      if (r.changelog?.kind === "archive") {
        changelog = link("#", "Changelog");
        changelog.title = "Looks for the CHANGELOG inside the package";
        changelog.addEventListener("click", (e) => {
          e.preventDefault();
          openLocalChangelog(r);
        });
      } else if (r.changelog) {
        changelog = link(r.changelog.url, { changelog: "Changelog", repository: "Repository", universe: "Typst Universe" }[r.changelog.kind]);
      } else if (r.found && r.universe) {
        changelog = link(r.universe, "Typst Universe");
      }

      const action = (text, title, onclick) => {
        const a = link("#", text);
        a.removeAttribute("target");
        a.title = title;
        a.addEventListener("click", (e) => {
          e.preventDefault();
          onclick();
        });
        return a;
      };
      const pkg = { namespace: r.namespace, name: r.name, version: r.version };
      const links = [changelog !== "—" && changelog];
      if (r.found && r.outdated && r.known) {
        links.push(action("Compare", `Show what changed in the files from ${r.version} to ${r.latest}`, () =>
          showVersionsDialog(view, pkg, { compare: [r.version, r.latest] }),
        ));
      }
      if (r.found) links.push(action("All versions", "List, compare, use or download any published version", () => showVersionsDialog(view, pkg)));
      const shownLinks = links.filter(Boolean);
      const changes = shownLinks.length
        ? shownLinks.flatMap((el, i) => (i ? [h("span", { style: { color: c.muted } }, " · "), el] : [el]))
        : "—";

      return h(
        "tr",
        {},
        h("td", { style: { ...cell, textAlign: "center" } }, check),
        h("td", { style: cell }, h("code", {}, `@${r.namespace}/${r.name}`)),
        h(
          "td",
          { style: cell },
          r.version,
          r.count > 1 && h("span", { style: { color: c.muted } }, ` (×${r.count})`),
          r.found && !r.known && h("div", { style: { color: c.warn, fontSize: "12px" } }, "unpublished version"),
        ),
        h("td", { style: cell }, latest),
        h("td", { style: cell }, changes),
      );
    });

    const outdatedCount = checkboxes.length;
    const plural = (n, one, many) => (n === 1 ? one : many);
    const summary = outdatedCount
      ? `${outdatedCount} of ${rows.length} ${plural(rows.length, "package", "packages")} ` +
        `${plural(outdatedCount, "has", "have")} a newer version.`
      : rows.length === 1
        ? "The package is up to date."
        : `All ${rows.length} packages are up to date.`;

    const btn = (text, primary, onclick) =>
      h(
        "button",
        {
          type: "button",
          onclick,
          style: {
            font: "inherit",
            padding: "7px 14px",
            borderRadius: "6px",
            cursor: "pointer",
            border: `1px solid ${primary ? c.accent : c.line}`,
            background: primary ? c.accent : "transparent",
            color: primary ? "#fff" : c.fg,
          },
        },
        text,
      );

    const close = () => {
      overlay.remove();
      view.focus();
    };
    const updateBtn = btn("Update selected", true, () => {
      const chosen = checkboxes.filter((x) => x.check.checked).map((x) => x.row);
      if (!chosen.length) return;
      if (view.state.readOnly) return toast("The document is read-only.", "error");
      const n = applyPackageUpdates(view, chosen);
      close();
      toast(
        n
          ? `${chosen.length} ${plural(chosen.length, "package", "packages")} updated (${n} ${plural(n, "import", "imports")}).`
          : "The imports were not found (has the document changed?).",
        n ? "success" : "error",
      );
    });

    function refresh() {
      const n = checkboxes.filter((x) => x.check.checked).length;
      updateBtn.disabled = n === 0;
      updateBtn.style.opacity = n ? "1" : "0.5";
      updateBtn.style.cursor = n ? "pointer" : "default";
      updateBtn.textContent = n ? `Update selected (${n})` : "Update selected";
    }

    const toggleAll =
      outdatedCount > 1 &&
      h("input", {
        type: "checkbox",
        checked: true,
        title: "Select or deselect all",
        onchange: (e) => {
          for (const x of checkboxes) x.check.checked = e.target.checked;
          refresh();
        },
      });

    const th = (text) => h("th", { style: { ...cell, background: c.head, fontWeight: "600" } }, text);
    const dialog = h(
      "div",
      {
        role: "dialog",
        "aria-modal": "true",
        "aria-label": "Package updates",
        style: {
          background: c.bg,
          color: c.fg,
          font: "14px/1.45 system-ui, sans-serif",
          borderRadius: "10px",
          boxShadow: "0 12px 40px rgba(0,0,0,.35)",
          width: "min(760px, 92vw)",
          maxHeight: "85vh",
          display: "flex",
          flexDirection: "column",
        },
      },
      h(
        "div",
        { style: { padding: "16px 20px 8px" } },
        h("div", { style: { fontSize: "17px", fontWeight: "600" } }, "Package updates"),
        h("div", { style: { color: c.muted, marginTop: "4px" } }, summary),
      ),
      h(
        "div",
        { style: { overflow: "auto", padding: "0 20px" } },
        h(
          "table",
          { style: { width: "100%", borderCollapse: "collapse" } },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", { style: { ...cell, background: c.head, textAlign: "center", width: "36px" } }, toggleAll || ""),
              th("Package"),
              th("Document version"),
              th("Latest version"),
              th("Changes"),
            ),
          ),
          h("tbody", {}, bodyRows),
        ),
      ),
      h(
        "div",
        { style: { display: "flex", justifyContent: "flex-end", gap: "8px", padding: "14px 20px 16px" } },
        btn("Close", false, close),
        outdatedCount > 0 && updateBtn,
      ),
    );

    const overlay = h(
      "div",
      {
        [ATTR]: "packages-dialog",
        style: {
          position: "fixed",
          inset: "0",
          zIndex: "2147483646",
          background: "rgba(0,0,0,.45)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        },
        onmousedown: (e) => {
          if (e.target === overlay) close();
        },
        onkeydown: (e) => {
          e.stopPropagation();
          if (e.key === "Escape") close();
        },
      },
      dialog,
    );
    document.body.appendChild(overlay);
    refresh();
    (outdatedCount ? updateBtn : dialog.querySelector("button")).focus();
  }

  /**
   * Lists the published versions of a package: compare, use, download, load into
   * the project. With `fromProject` (opened from File in the project the package
   * is published from) there is no document import: versions can be compared
   * with the current project and restored into it instead.
   */
  async function showVersionsDialog(view, pkg, { compare, fromProject = false } = {}) {
    const busy = toast(`Reading the versions of ${pkg.name}…`, "info", 0);
    let versions;
    try {
      versions = await listVersions(pkg.namespace, pkg.name);
    } catch (err) {
      return toast(`Could not list the versions: ${err.message}`, "error", 6000);
    } finally {
      busy.remove();
    }
    if (!versions.length) return toast(`${pkg.name} has no published versions.`, "info");

    const full = `@${pkg.namespace}/${pkg.name}`;
    const { dialog, close, c } = openModal({ id: "versions-dialog", label: `Versions of ${full}`, width: "820px" });
    const btn = (text, primary, onclick) => makeButton(c, text, primary, onclick);
    const small = (text, title, onclick) =>
      h(
        "button",
        {
          type: "button",
          title,
          onclick,
          style: {
            font: "inherit",
            fontSize: "12px",
            padding: "2px 8px",
            borderRadius: "5px",
            cursor: "pointer",
            border: `1px solid ${c.line}`,
            background: "transparent",
            color: c.fg,
            whiteSpace: "nowrap",
          },
        },
        text,
      );
    const tag = (text, color) =>
      h("span", { style: { fontSize: "11px", color, border: `1px solid ${color}`, borderRadius: "4px", padding: "0 5px", marginLeft: "6px" } }, text);
    const date = (t) => (t ? new Date(t * 1000).toLocaleDateString("en", { dateStyle: "medium" }) : "");
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const latest = versions[0].version;
    const names = versions.map((v) => v.version);
    const previous = (v) => names[names.indexOf(v) + 1] ?? null;
    const PROJECT = "@project"; // compare target: the files of the open project
    const label = (v) => (v === PROJECT ? "the current project" : v);

    const header = h(
      "div",
      { style: { padding: "16px 20px 8px" } },
      h("div", { style: { fontSize: "17px", fontWeight: "600" } }, h("code", {}, full)),
      h(
        "div",
        { style: { color: c.muted, marginTop: "4px" } },
        fromProject
          ? `${plural(versions.length, "version", "versions")} published from this project`
          : `${plural(versions.length, "published version", "published versions")} · the document uses ${pkg.version}`,
      ),
    );
    const body = h("div", { style: { overflow: "auto", padding: "0 20px", flex: "1", minHeight: "0" } });
    const footer = h("div", { style: { display: "flex", justifyContent: "flex-end", gap: "8px", padding: "14px 20px 16px" } });
    dialog.append(header, body, footer);

    const closeAll = () => {
      close();
      view?.focus();
      document.querySelector(`[${ATTR}="packages-dialog"]`)?.remove();
    };

    let projectSnapshot = null; // the open project's files, read once per dialog
    function projectFiles() {
      projectSnapshot ??= captureProjectBackup()
        .then(async (backup) => {
          const files = await readZip(new File([backup.blob], backup.name), { unwrap: false });
          return Promise.all(files.map(async (f) => ({ path: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
        })
        .catch((err) => {
          projectSnapshot = null;
          throw new Error(`could not read the current project (${err.message})`);
        });
      return projectSnapshot;
    }
    const filesOf = (v) => (v === PROJECT ? projectFiles() : packageFiles(pkg.namespace, pkg.name, v));

    function useVersion(version) {
      if (view.state.readOnly) return toast("The document is read-only.", "error");
      const n = applyPackageUpdates(view, [{ ...pkg, latest: version }]);
      closeAll();
      toast(
        n ? `${full} now uses ${version} (${plural(n, "import", "imports")} changed).` : "The imports were not found (has the document changed?).",
        n ? "success" : "error",
      );
    }

    async function downloadVersion(version) {
      const working = toast(`Downloading ${pkg.name} ${version}…`, "info", 0);
      try {
        downloadBlob(makeZip(await packageFiles(pkg.namespace, pkg.name, version)), `${pkg.name}-${version}.zip`);
      } catch (err) {
        toast(`Could not download it: ${err.message}`, "error", 6000);
      } finally {
        working.remove();
      }
    }

    async function loadIntoProject(version) {
      const working = toast(`Reading ${pkg.name} ${version}…`, "info", 0);
      let files;
      try {
        files = await packageFiles(pkg.namespace, pkg.name, version);
      } catch (err) {
        return toast(`Could not read it: ${err.message}`, "error", 6000);
      } finally {
        working.remove();
      }
      closeAll();
      // Package archives keep their paths from the project root: no unwrapping.
      const uploads = toRootPaths(files, false).map((f) => new File([f.data], f.path, { type: mimeOf(f.path) }));
      await uploadToRoot(uploads);
    }

    const versionSelect = (value) =>
      h(
        "select",
        {
          style: { font: "inherit", background: c.bg, color: c.fg, border: `1px solid ${c.line}`, borderRadius: "5px", padding: "3px 6px" },
        },
        fromProject && h("option", { value: PROJECT, selected: value === PROJECT }, "Current project"),
        names.map((v) => h("option", { value: v, selected: v === value }, v)),
      );

    function showList() {
      const docKnown = names.includes(pkg.version);
      // From the package's own project, the default answers "what changed since I last published?".
      const fromSel = versionSelect(fromProject ? latest : docKnown && pkg.version !== latest ? pkg.version : previous(latest) ?? latest);
      const toSel = versionSelect(fromProject ? PROJECT : latest);
      const compareBar = h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", padding: "6px 0 12px" } },
        h("span", { style: { fontWeight: "600" } }, "Compare"),
        fromSel,
        "→",
        toSel,
        small("Show changes", "Show the files that differ between the two versions", () => showChanges(fromSel.value, toSel.value)),
      );

      const cell = { padding: "7px 8px", borderBottom: `1px solid ${c.line}`, textAlign: "left", verticalAlign: "middle" };
      const th = (text) => h("th", { style: { ...cell, background: c.head, fontWeight: "600", position: "sticky", top: "0" } }, text);
      const rows = versions.map((v) => {
        const prev = previous(v.version);
        const inDoc = !fromProject && v.version === pkg.version;
        const actions = h(
          "div",
          { style: { display: "flex", gap: "6px", flexWrap: "nowrap", justifyContent: "flex-end" } },
          !fromProject && !inDoc && view &&
            small("Use", `Change the imports of ${full} in this document to ${v.version}`, () => useVersion(v.version)),
          prev && small("Changes", `What changed from ${prev} to ${v.version}`, () => showChanges(prev, v.version)),
          fromProject &&
            small("Compare with project", `What changed in this project since ${v.version}`, () => showChanges(v.version, PROJECT)),
          small("Download ZIP", `Download the files of ${v.version} as a ZIP`, () => downloadVersion(v.version)),
          pkg.namespace === "local" &&
            small(
              fromProject ? "Restore…" : "Load into project…",
              (fromProject
                ? "Upload the files of this version to this project, replacing the current ones. "
                : "Upload the files of this version to the root of this project, for example to restore the project the package " +
                  "is published from. ") +
                "Overwritten files are protected as chosen in the upload safety dialog; files that are not in the version are kept.",
              () => loadIntoProject(v.version),
            ),
        );
        return h(
          "tr",
          {},
          h(
            "td",
            { style: cell },
            h("strong", {}, v.version),
            inDoc && tag("in document", c.accent),
            v.version === latest && tag("latest", c.ok),
          ),
          h("td", { style: { ...cell, color: c.muted, whiteSpace: "nowrap" } }, date(v.updatedAt)),
          h("td", { style: { ...cell, color: c.muted, whiteSpace: "nowrap" } }, v.compiler ? `Typst ≥ ${v.compiler}` : ""),
          h("td", { style: { ...cell, width: "1%" } }, actions),
        );
      });

      body.replaceChildren(
        compareBar,
        h(
          "table",
          { style: { width: "100%", borderCollapse: "collapse" } },
          h("thead", {}, h("tr", {}, th("Version"), th("Published"), th("Requires"), th(""))),
          h("tbody", {}, rows),
        ),
      );
      footer.replaceChildren(btn("Close", false, close));
    }

    function renderDiff(ops) {
      const CONTEXT = 3;
      const MAX_ROWS = 4000;
      const show = new Uint8Array(ops.length);
      ops.forEach((o, i) => {
        if (o.t === " ") return;
        for (let j = Math.max(0, i - CONTEXT); j <= Math.min(ops.length - 1, i + CONTEXT); j++) show[j] = 1;
      });
      const rows = [];
      let oldNo = 0;
      let newNo = 0;
      let skipped = 0;
      const num = (n) => h("span", { style: { color: c.muted, minWidth: "3.2em", textAlign: "right", userSelect: "none", flex: "none" } }, n);
      const flush = () => {
        if (!skipped) return;
        rows.push(h("div", { style: { color: c.muted, background: c.head, padding: "1px 8px" } }, `⋯ ${plural(skipped, "unchanged line", "unchanged lines")}`));
        skipped = 0;
      };
      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        if (o.t !== "+") oldNo++;
        if (o.t !== "-") newNo++;
        if (!show[i]) {
          skipped++;
          continue;
        }
        flush();
        if (rows.length >= MAX_ROWS) {
          rows.push(h("div", { style: { color: c.warn, padding: "4px 8px" } }, "The rest of the changes are not shown."));
          break;
        }
        rows.push(
          h(
            "div",
            { style: { display: "flex", gap: "8px", padding: "0 8px", background: o.t === "+" ? c.add : o.t === "-" ? c.del : "transparent" } },
            num(o.t === "+" ? "" : String(oldNo)),
            num(o.t === "-" ? "" : String(newNo)),
            h("span", { style: { userSelect: "none", width: "1em", flex: "none" } }, o.t),
            h("span", { style: { whiteSpace: "pre-wrap", wordBreak: "break-word", flex: "1" } }, o.line),
          ),
        );
      }
      flush();
      return h(
        "div",
        { style: { font: "12px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace", border: `1px solid ${c.line}`, borderRadius: "6px", overflow: "auto", maxHeight: "50vh", margin: "6px 0 4px" } },
        rows,
      );
    }

    async function showChanges(from, to) {
      footer.replaceChildren(btn("Back", false, showList), btn("Close", false, close));
      if (from === to) {
        body.replaceChildren(h("div", { style: { padding: "16px 0", color: c.muted } }, "Choose two different versions to compare."));
        return;
      }
      body.replaceChildren(h("div", { style: { padding: "16px 0", color: c.muted } }, `Comparing ${label(from)} → ${label(to)}…`));
      const withProject = from === PROJECT || to === PROJECT;
      let diff;
      try {
        // Read the project first: it briefly opens Typst's File menu.
        const projectSide = withProject ? await projectFiles() : null;
        const [a, b] = await Promise.all([from === PROJECT ? projectSide : filesOf(from), to === PROJECT ? projectSide : filesOf(to)]);
        diff = comparePackages(a, b);
      } catch (err) {
        body.replaceChildren(h("div", { style: { padding: "16px 0", color: c.warn } }, `Could not compare them: ${err.message}`));
        return;
      }
      if (!body.isConnected) return;

      const count = (status) => diff.filter((d) => d.status === status).length;
      const summary = diff.length
        ? `${plural(diff.length, "file", "files")} changed: ${count("modified")} modified, ${count("added")} added, ${count("removed")} removed.`
        : withProject
          ? `The project has exactly the same files as ${from === PROJECT ? to : from}.`
          : "Both versions have exactly the same files.";
      const badge = { added: ["A", c.ok], removed: ["D", c.warn], modified: ["M", c.accent] };
      const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
      const items = diff.map((d) => {
        const [letter, color] = badge[d.status];
        const stats = d.binary
          ? h("span", { style: { color: c.muted } }, `binary · ${kb(d.sizes[0])} → ${kb(d.sizes[1])}`)
          : d.eolOnly
            ? h("span", { style: { color: c.muted } }, "line endings only")
            : d.ops
            ? h("span", {}, h("span", { style: { color: c.ok } }, `+${d.adds}`), " ", h("span", { style: { color: c.warn } }, `−${d.dels}`))
            : h("span", { style: { color: c.muted } }, "too many changes to show");
        const content = d.binary
          ? h("div", { style: { color: c.muted, padding: "4px 0 8px" } }, "Binary file: its contents are not compared line by line.")
          : d.eolOnly
            ? h("div", { style: { color: c.muted, padding: "4px 0 8px" } }, "The text is the same; only the line endings (CRLF/LF) or the final newline changed.")
            : d.ops
            ? renderDiff(d.ops)
            : h("div", { style: { color: c.muted, padding: "4px 0 8px" } }, "The file changed in too many lines to show the differences.");
        const open = diff.length <= 4 && !d.binary && !d.eolOnly;
        const chevron = h("span", { style: { color: c.muted, width: "0.8em", flex: "none" } }, open ? "▾" : "▸");
        return h(
          "details",
          {
            open,
            ontoggle: (e) => (chevron.textContent = e.target.open ? "▾" : "▸"),
            style: { borderBottom: `1px solid ${c.line}`, padding: "6px 0" },
          },
          h(
            "summary",
            { style: { cursor: "pointer", display: "flex", gap: "10px", alignItems: "baseline" } },
            chevron,
            h("span", { title: d.status, style: { color, fontWeight: "700", width: "1em" } }, letter),
            h("code", { style: { flex: "1" } }, d.path),
            stats,
          ),
          content,
        );
      });
      body.replaceChildren(
        h(
          "div",
          { style: { padding: "4px 0 10px" } },
          h("div", { style: { fontWeight: "600" } }, `Changes from ${label(from)} to ${label(to)}`),
          h("div", { style: { color: c.muted } }, summary),
          withProject &&
            h(
              "div",
              { style: { color: c.muted, fontSize: "12px", marginTop: "2px" } },
              "Files left out when publishing (the exclude list of typst.toml) show up as only in the project.",
            ),
        ),
        ...items,
      );
    }

    if (compare) showChanges(...compare);
    else showList();
  }

  let checkingPackages = false;

  async function checkPackagesAction() {
    if (checkingPackages) return;
    const view = getEditorView();
    if (!view) return toast("No document is open in the editor.", "error");
    if (!isTypstFile()) return toast(`Only .typ files can be checked (${currentFileName()}).`, "error");

    const packages = findPackages(view.state.doc.toString());
    if (!packages.length) return toast("The document does not import any @preview or @local package.", "info");

    const checkers = {
      preview: checkPreviewPackages,
      local: checkLocalPackages,
    };

    checkingPackages = true;
    const busy = toast("Checking for package updates…", "info", 0);
    try {
      // Each namespace is checked on its own so that one failing does not hide the other.
      const results = new Map();
      await Promise.all(
        Object.entries(checkers).map(async ([namespace, check]) => {
          const group = packages.filter((p) => p.namespace === namespace);
          if (!group.length) return;
          let rows;
          try {
            rows = await check(group.map(({ name, version }) => ({ name, version })));
          } catch (err) {
            rows = group.map(({ name, version }) => ({ name, version, found: false, error: err.message }));
          }
          group.forEach((p, i) => results.set(pkgKey(p), { ...rows[i], namespace, count: p.count }));
        }),
      );
      // Same order as the imports after Format: @local first, then @preview.
      const order = { local: 0, preview: 1 };
      const rows = packages.map((p) => results.get(pkgKey(p)));
      rows.sort((a, b) => order[a.namespace] - order[b.namespace]);
      showPackageReport(view, rows);
    } catch (err) {
      toast(`Could not check the packages: ${err.message}`, "error", 6000);
    } finally {
      busy.remove();
      checkingPackages = false;
    }
  }

  /**
   * Entries added at the end of Typst's "Edit" menu, after a separator.
   * To add a feature, append an object here.
   *   keybind:  text shown in the menu
   *   shortcut: matcher for the keyboard shortcut (active while the editor has focus)
   *   enabled:  optional, returns false to grey the entry out
   */
  const EDIT_MENU_ACTIONS = [
    {
      id: "format",
      label: "Format",
      keybind: "Shift-Alt-F",
      shortcut: (e) => e.shiftKey && e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyF",
      enabled: () => isTypstFile(),
      run: formatAction,
    },
    {
      id: "check-packages",
      label: "Check package updates…",
      enabled: () => isTypstFile(),
      run: checkPackagesAction,
    },
    {
      id: "next-problem",
      label: "Next problem",
      keybind: "F8",
      shortcut: (e) => e.key === "F8" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey,
      run: () => goToProblem(1),
    },
    {
      id: "previous-problem",
      label: "Previous problem",
      keybind: "Shift-F8",
      shortcut: (e) => e.key === "F8" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey,
      run: () => goToProblem(-1),
    },
  ];

  // ---------------------------------------------------------------------------
  // Keyboard shortcuts
  // ---------------------------------------------------------------------------
  document.addEventListener(
    "keydown",
    (e) => {
      if (!viewFrom(e.target)) return;
      const action = EDIT_MENU_ACTIONS.find((a) => a.shortcut?.(e));
      if (!action || action.enabled?.() === false) return;
      e.preventDefault();
      e.stopPropagation();
      action.run();
    },
    true,
  );

  // ---------------------------------------------------------------------------
  // Menu injection
  // ---------------------------------------------------------------------------
  function menuBarButton(label) {
    return [...document.querySelectorAll('header button[aria-haspopup="true"]')].find(
      (b) => b.textContent.trim() === label,
    );
  }

  function openMenuList() {
    return document.querySelector('[class*="_contextMenu_"] ul[role="menu"]');
  }

  function closeMenu(ul, button) {
    ul.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    setTimeout(() => {
      if (button.getAttribute("aria-expanded") === "true") button.click();
    }, 0);
  }

  // Typst sizes a menu once, when it opens (calculatePosition): it moves it up
  // or gives it a fixed height and a scroll. Our entries come later, so a menu
  // that fitted without them can run past the bottom of the window with no
  // scroll: fitOpenMenus() limits it. And with a fixed height Typst lays small
  // arrows over the first and last entries (the bottom one only goes when
  // scrollHeight - scrollTop === clientHeight exactly, rarely so with display
  // scaling): padding in the list lets those entries scroll clear of them.
  const MENU_MARGIN = 8; // Typst's WINDOW_PADDING
  const MENU_CSS = `
[class*="_contextMenu_"][style*="height:"]:not([style*="height: auto"]) > ul { padding: 12px 0 !important; }
`;
  {
    const style = document.createElement("style");
    style.id = `${ATTR}-menu-css`;
    style.textContent = MENU_CSS;
    document.head.appendChild(style);
  }

  /** Gives a scroll to open menus that our entries made taller than the window. */
  function fitOpenMenus() {
    const limit = window.innerHeight - MENU_MARGIN;
    for (const menu of document.querySelectorAll('[class*="_contextMenu_"]')) {
      if (!menu.querySelector(`[${ATTR}]`)) continue; // only menus we lengthened
      const r = menu.getBoundingClientRect();
      if (r.bottom <= limit + 0.5) continue;
      const top = parseFloat(menu.style.top);
      if (!Number.isFinite(top)) continue;
      // Stay under the menu bar button when there is room for a few entries;
      // else move up, as Typst does.
      const newTop = limit - r.top >= 160 ? r.top : Math.max(MENU_MARGIN, limit - r.height);
      if (newTop !== r.top) menu.style.top = `${top + newTop - r.top}px`;
      if (newTop + r.height > limit) {
        const frame = r.height - parseFloat(getComputedStyle(menu).height); // padding + border (content-box)
        menu.style.height = `${limit - newTop - (frame > 0 ? frame : 0)}px`;
      }
    }
  }

  /** Small dot that tells the entries added by this extension apart from Typst's own. */
  function extensionMark() {
    const dot = document.createElement("span");
    dot.setAttribute(ATTR, "mark");
    dot.setAttribute("aria-hidden", "true");
    dot.title = "Added by Typst Web Extras";
    Object.assign(dot.style, {
      display: "inline-block",
      width: "5px",
      height: "5px",
      marginLeft: "7px",
      borderRadius: "50%",
      background: "#4f8ef7",
      opacity: "0.75",
      verticalAlign: "middle",
      position: "relative",
      top: "-1px",
    });
    return dot;
  }

  function buildItem(action, template, ul, button) {
    const li = document.createElement("li");
    // The template may be a ticked entry: copy its look, not its tick.
    li.className = [...template.classList].filter((c) => !/^_checked_/.test(c)).join(" ");
    li.setAttribute(ATTR, action.id);
    li.setAttribute("role", "menuitem");
    li.setAttribute("tabindex", "-1");
    li.setAttribute("data-selected", "false");

    const disabled = action.enabled?.() === false;
    li.setAttribute("aria-disabled", String(disabled));
    if (disabled) li.style.opacity = "0.5";
    // Greyed-out entries stay visible; the tooltip says why they are unavailable.
    const hint = disabled ? action.disabledHint?.() : action.hint;
    if (hint) li.title = hint;

    if (action.checked) {
      // Same markup as Typst's own toggles: aria-checked, its _checked_ class and the tick icon.
      const on = action.checked();
      li.setAttribute("aria-checked", String(on));
      const ref = ul.querySelector('li[aria-checked="true"]');
      const checkedClass = [...(ref?.classList ?? [])].find((c) => /^_checked_/.test(c));
      if (on && checkedClass) li.classList.add(checkedClass);
      const tick = on && ref?.querySelector(":scope > svg");
      if (tick) li.prepend(tick.cloneNode(true));
    }

    const [labelTpl, keyTpl] = template.querySelectorAll(":scope > span");
    const label = document.createElement("span");
    label.className = labelTpl?.className ?? "";
    label.textContent = action.label;
    label.appendChild(extensionMark());
    li.appendChild(label);
    if (action.keybind) {
      const key = document.createElement("span");
      key.className = keyTpl?.className ?? "";
      key.textContent = action.keybind;
      li.appendChild(key);
    }

    // Typst highlights the entry whose data-menu/data-item is under the pointer
    // (window mousemove) and keeps the last one otherwise, so with ours hovered
    // two entries looked selected. Item -1 is its own "none" (as when the
    // pointer leaves the menu); the children let the pointer through to the li.
    if (template.dataset.menu !== undefined) {
      li.dataset.menu = template.dataset.menu;
      li.dataset.item = "-1";
      for (const child of li.children) child.style.pointerEvents = "none";
    }

    li.addEventListener("mouseenter", () => {
      if (!disabled) li.setAttribute("data-selected", "true");
    });
    li.addEventListener("mouseleave", () => li.setAttribute("data-selected", "false"));
    li.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (disabled) return;
      closeMenu(ul, button);
      action.run();
    });
    return li;
  }

  // The project a @local package is published from knows its versions
  // (`packages` in Typst's GraphQL API). In that project only, File gets an
  // entry to open them.
  const GRAPHQL_API = "https://api.typst.app/v1/graphql";
  const publishedFrom = { projectId: null, packages: [], loading: null };

  function refreshPublishedPackages() {
    const projectId = currentProjectId();
    if (!projectId || publishedFrom.loading) return;
    if (publishedFrom.projectId !== projectId) Object.assign(publishedFrom, { projectId, packages: [] });
    publishedFrom.loading = fetch(GRAPHQL_API, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: "query TypstExtPackages($id: ID!) { project(id: $id) { packages { name version created } } }",
        variables: { id: projectId },
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const list = json?.data?.project?.packages;
        if (Array.isArray(list) && publishedFrom.projectId === projectId) {
          publishedFrom.packages = list.filter((p) => /^[a-z0-9][a-z0-9_-]*$/.test(p.name));
          injectFileMenu(); // the menu may already be open
        }
      })
      .catch(() => {})
      .finally(() => (publishedFrom.loading = null));
  }

  /** Name of the package published from this project (the most recent one if it was renamed). */
  function publishedPackageName() {
    const list = publishedFrom.projectId === currentProjectId() ? publishedFrom.packages : [];
    if (!list.length) return null;
    return list.reduce((a, b) => (String(b.created ?? "") > String(a.created ?? "") ? b : a)).name;
  }

  /**
   * Entries added to Typst's File menu, each after the Typst entry whose label
   * starts with `after` (at the end if there is none). Entries that do not apply
   * to this project stay visible, greyed out, with a tooltip saying why.
   */
  const FILE_MENU_ACTIONS = [
    {
      id: "file-upload-folder",
      after: "Upload file",
      label: "Upload folder to root…",
      hint: "Upload a folder's contents to the project root, overwriting files with the same path",
      run: uploadFolderAction,
    },
    {
      id: "file-upload-zip",
      after: "Upload file",
      label: "Upload ZIP to root…",
      hint: "Upload the files of a ZIP (for example a project backup) to the project root, overwriting files with the same path",
      run: uploadZipAction,
    },
    {
      id: "package-versions",
      after: ["Package project", "Backup project"], // a published project has no "Package project"
      label: "Package versions…",
      enabled: () => Boolean(publishedPackageName()),
      disabledHint: () =>
        publishedFrom.loading && !publishedPackageName()
          ? "Checking whether this project is published as a package…"
          : "Only in a project published as a @local package (File → Package project)",
      run: () => {
        const name = publishedPackageName();
        if (name) showVersionsDialog(getEditorView(), { namespace: "local", name, version: null }, { fromProject: true });
      },
    },
  ];

  let fileMenuWasOpen = false;

  function injectFileMenu() {
    const button = menuBarButton("File");
    const open = button?.getAttribute("aria-expanded") === "true";
    if (open && !fileMenuWasOpen) refreshPublishedPackages(); // a version may have just been published
    fileMenuWasOpen = open;
    if (!open) return;
    const ul = openMenuList();
    if (!ul) return;
    // Rebuild when availability changes while the menu is open (e.g. the package check finishes).
    const state = FILE_MENU_ACTIONS.map((a) => (a.enabled?.() === false ? 0 : 1)).join("");
    if (ul.getAttribute(`${ATTR}-state`) === state && ul.querySelector(`[${ATTR}]`)) return;
    for (const el of ul.querySelectorAll(`[${ATTR}]`)) if (el.tagName !== "SPAN") el.remove();
    ul.setAttribute(`${ATTR}-state`, state);

    const items = [...ul.querySelectorAll('li[role="menuitem"]')];
    const template = items.find((li) => !li.hasAttribute("aria-checked") && li.querySelector(":scope > span")) ?? items[0];
    if (!template) return;
    const lastAfter = new Map(); // anchor label → last entry inserted after it
    for (const action of FILE_MENU_ACTIONS) {
      const labels = [action.after].flat();
      const anchor = labels.map((l) => items.find((li) => li.textContent.trim().startsWith(l))).find(Boolean);
      const key = anchor ?? "end";
      let after = lastAfter.get(key) ?? anchor;
      if (!after) {
        after = ul.querySelector(`hr[${ATTR}="separator"]`);
        if (!after) {
          after = document.createElement("hr");
          after.setAttribute(ATTR, "separator");
          ul.appendChild(after);
        }
        while (after.nextElementSibling) after = after.nextElementSibling;
      }
      const li = buildItem(action, template, ul, button);
      after.after(li);
      lastAfter.set(key, li);
    }
  }

  // --- View → Compact layout -------------------------------------------------
  // Trims the paddings and margins around Typst's panels so the editor and the
  // preview get more room. Only CSS (scoped by an attribute on <html>), plus the
  // splitter gutters, which React sets inline as "12px" between the panes.

  const COMPACT_KEY = "typstext:compact";
  const COMPACT_ATTR = `${ATTR}-compact`;
  const GUTTER_ATTR = `${ATTR}-gutter`; // splitters whose gutter we narrowed
  const SCROLLING_ATTR = `${ATTR}-scrolling`; // scroll areas whose scrollbar is showing
  const ON = `html[${COMPACT_ATTR}]`;
  const rail = '[class*="_navbar_"][class*="_sidebar_"]';
  const COMPACT_CSS = `
${ON} [class*="_app_"]:has(> header[class*="_infobar_"]) {
  grid-template-columns: 40px minmax(0, 1fr) !important;
  grid-template-rows: 28px minmax(0, 1fr) !important;
  margin-right: 0 !important;
}
${ON} header[class*="_infobar_"] { padding-top: 2px !important; }
${ON} ${rail} [class*="_buttons_"] { margin-top: 28px !important; }
${ON} ${rail} [class*="_button_"] { padding: 10px !important; }
${ON} ${rail} [class*="_button_"]::before { top: 4px !important; left: 4px !important; width: 32px !important; height: 32px !important; }
${ON} ${rail} [class*="_logo_"] { display: none !important; }
/* Dashboard rail (no project open): user and team avatars are 40px + 10px
   padding, wider than the 40px column. */
${ON} ${rail} { width: 40px !important; min-width: 0 !important; overflow: hidden; }
${ON} ${rail} [class*="_dashboard_"] [class*="_button_"]:has(> [class*="_avatar_"]) { padding: 6px !important; }
${ON} ${rail} [class*="_dashboard_"] [class*="_avatar_"] { width: 28px !important; height: 28px !important; min-width: 0 !important; }
${ON} ${rail} [class*="_dashboard_"] [class*="_avatar_"] > img { width: 100% !important; height: 100% !important; }
${ON} ${rail} [class*="_sidebarButtonStatus_"] { top: 2px !important; left: auto !important; right: 1px !important; transform: scale(0.8); }
${ON} [class*="_mainArea_"] > [class*="_panel_"] { margin-top: 0 !important; }
${ON} [class*="_panel_"] > [class*="_titleBar_"] { padding: 4px 8px !important; }
${ON} [class*="_splitter_"] [class*="_toolbar_"] { padding-top: 4px !important; padding-bottom: 4px !important; }
/* The app decides which pages to paint (determineVisibleRange) by adding
   DEFAULT_GAP × zoom above each page, not from the DOM: a narrower gap or top
   padding makes the computed tops drift below the real ones and the next page
   stays blank until scrolled further. So they are narrowed only while our
   patch of that method (which measures the DOM) is in place; otherwise only
   the sides and the bottom are trimmed. */
${ON} [class*="_preview_"] { padding: var(--gap) 6px 6px !important; scrollbar-gutter: auto !important; }
${ON}[${ATTR}-range-patched] [class*="_preview_"] { padding: 6px !important; gap: 8px !important; }

/* Thin scrollbars, invisible until used: Chrome no longer has overlay
   scrollbars, so they keep 6px but show only while scrolling or when the
   pointer is near the edge of that scroll area. */
${ON} ::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
${ON} ::-webkit-scrollbar-track, ${ON} ::-webkit-scrollbar-corner { background: transparent; }
${ON} ::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
${ON} ::-webkit-scrollbar-thumb { background: transparent; border-radius: 3px; }
${ON} [${SCROLLING_ATTR}]::-webkit-scrollbar-thumb { background: rgba(140, 140, 150, 0.55); }
${ON} [${SCROLLING_ATTR}]::-webkit-scrollbar-thumb:hover,
${ON} [${SCROLLING_ATTR}]::-webkit-scrollbar-thumb:active { background: rgba(140, 140, 150, 0.85); }
`;

  let compact = false;

  function loadCompact() {
    try {
      return localStorage.getItem(COMPACT_KEY) === "1";
    } catch {
      return false;
    }
  }

  /** Narrows (or restores) the 12px gutters between panes. */
  function patchSplitters() {
    const sel = compact ? '[class*="_splitter_"][style*="12px"]' : `[${GUTTER_ATTR}]`;
    for (const el of document.querySelectorAll(sel)) {
      for (const prop of ["gridTemplateColumns", "gridTemplateRows"]) {
        const value = el.style[prop];
        if (!value) continue;
        const next = compact
          ? value.replace(/(^|\s)12px(?=\s|$)/, (_, pre) => `${pre}6px`)
          : value.replace(/(^|\s)6px(?=\s|$)/, (_, pre) => `${pre}12px`);
        if (next !== value) el.style[prop] = next;
      }
      el.toggleAttribute(GUTTER_ATTR, compact);
    }
  }

  function applyCompact(value, save = true) {
    compact = value;
    if (!document.getElementById(`${ATTR}-compact-css`)) {
      const style = document.createElement("style");
      style.id = `${ATTR}-compact-css`;
      style.textContent = COMPACT_CSS;
      document.head.appendChild(style);
    }
    document.documentElement.toggleAttribute(COMPACT_ATTR, compact);
    patchSplitters();
    try {
      pagedPreview()?.render?.(); // the page gap changed: paint what is now on screen
    } catch {
      // the next scroll repaints
    }
    if (save) {
      try {
        localStorage.setItem(COMPACT_KEY, compact ? "1" : "0");
      } catch {
        // storage unavailable: it lasts until the page is reloaded
      }
    }
  }

  // React rewrites a splitter's inline grid when a pane is resized: narrow it again.
  new MutationObserver((records) => {
    if (!compact) return;
    if (records.some((r) => typeof r.target.className === "string" && r.target.className.includes("_splitter_"))) {
      patchSplitters();
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["style"], subtree: true });

  // Show a scroll area's scrollbar while it scrolls and when the pointer is near its edge.
  const hideTimers = new WeakMap();
  const EDGE = 16; // px from the right or bottom edge

  function revealScrollbar(el) {
    if (!el.hasAttribute(SCROLLING_ATTR)) el.setAttribute(SCROLLING_ATTR, "");
    clearTimeout(hideTimers.get(el));
    hideTimers.set(el, setTimeout(() => el.removeAttribute(SCROLLING_ATTR), 1000));
  }

  document.addEventListener(
    "scroll",
    (e) => {
      if (compact && e.target instanceof Element) revealScrollbar(e.target);
    },
    { capture: true, passive: true },
  );

  let pointerFrame = 0;
  document.addEventListener(
    "pointermove",
    (e) => {
      if (!compact || pointerFrame || e.buttons) return;
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        for (let el = e.target instanceof Element ? e.target : null; el && el !== document.documentElement; el = el.parentElement) {
          const vertical = el.scrollHeight > el.clientHeight + 1;
          const horizontal = el.scrollWidth > el.clientWidth + 1;
          if (!vertical && !horizontal) continue;
          const overflow = getComputedStyle(el);
          if (!/(auto|scroll)/.test(overflow.overflowY + overflow.overflowX)) continue;
          const r = el.getBoundingClientRect();
          if ((vertical && e.clientX >= r.right - EDGE) || (horizontal && e.clientY >= r.bottom - EDGE)) revealScrollbar(el);
        }
      });
    },
    { passive: true },
  );

  // --- View → Preview click skips template code -------------------------------
  // A click in the preview makes the app ask the compiler worker
  //   {tag: "request", id, name: "jumpFromClick", args: {kind: "paged", index, x, y}}
  // (page index, point in pt) and it answers {tag: "response", id, response}
  // with {kind: "source", path, pos[, package]} or null. Content made by a
  // template or package answers with that file. When enabled, a plain click
  // whose answer is not the file open in the editor looks for the nearest
  // point of the page whose answer is that file and hands the app that answer
  // instead. Shift+click (or any modifier) keeps Typst's own jump. On anything
  // unexpected (other message shapes, no answer) the app's request goes through
  // untouched.

  const SMART_JUMP_KEY = "typstext:smart-jump";
  let smartJump = false;
  try {
    smartJump = localStorage.getItem(SMART_JUMP_KEY) === "1";
  } catch {
    // storage unavailable: stays off
  }

  function setSmartJump(value) {
    smartJump = value;
    try {
      localStorage.setItem(SMART_JUMP_KEY, value ? "1" : "0");
    } catch {
      // lasts until the page is reloaded
    }
    toast(
      value
        ? "A preview click on what a template or package made now goes to your nearest text, not to their code. Shift+click goes to their code."
        : "Preview click back to Typst's default.",
      "info",
    );
  }

  // Modifiers of the last click in the preview (the request is sent from it).
  let lastClick = { time: 0, modified: false };
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target instanceof Element && e.target.closest('[class*="_preview_"]'))
        lastClick = { time: Date.now(), modified: e.shiftKey || e.ctrlKey || e.altKey || e.metaKey };
    },
    true,
  );

  const PROBE_ID_BASE = 2_000_000_000; // far from the app's own request ids
  let probeSeq = 0;
  const workerPost = Worker.prototype.postMessage;
  let compilerWorker = null; // the worker that renders the preview (seen by the hook below)

  /** Asks the worker where a point leads, without the app seeing the answer used. */
  function probeJump(worker, args, timeoutMs = 1500) {
    return askWorker(worker, "jumpFromClick", args, timeoutMs);
  }

  /** Sends the worker a request of our own; the app ignores the answer (unknown id). */
  function askWorker(worker, name, args, timeoutMs = 1500) {
    return new Promise((resolve) => {
      const id = PROBE_ID_BASE + (probeSeq++ % 1_000_000);
      const done = (value) => {
        clearTimeout(timer);
        worker.removeEventListener("message", onMessage);
        resolve(value);
      };
      const onMessage = (e) => {
        if (e.data?.tag === "response" && e.data.id === id) done({ ok: true, response: e.data.response ?? null });
      };
      const timer = setTimeout(() => done({ ok: false }), timeoutMs);
      worker.addEventListener("message", onMessage);
      workerPost.call(worker, { tag: "request", id, name, args });
    });
  }

  const baseName = (path) => String(path).split("/").pop();

  /** True if a jump answer points into the file open in the editor. */
  function inOpenFile(r) {
    if (!r || r.kind !== "source" || r.package) return false;
    const open = currentFileName();
    return open === null || baseName(r.path) === open;
  }

  /**
   * Nearest point (rings of growing radius around the click) whose answer is in
   * the open file. Up to ~120pt away, about a third of an A4 page width.
   */
  async function nearestOwnText(worker, args) {
    const STEP = 6; // pt
    const MAX_RADIUS = 120;
    for (let radius = STEP; radius <= MAX_RADIUS; radius += STEP) {
      const n = Math.max(8, Math.round((2 * Math.PI * radius) / STEP));
      const points = [];
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        const x = args.x + radius * Math.cos(a);
        const y = args.y + radius * Math.sin(a);
        if (x >= 0 && y >= 0) points.push({ ...args, x, y });
      }
      const answers = await Promise.all(points.map((p) => probeJump(worker, p)));
      if (answers.some((a) => !a.ok)) return null;
      // Same ring: prefer the point closest in height (same line first).
      let best = null;
      answers.forEach((a, i) => {
        if (!inOpenFile(a.response)) return;
        const dy = Math.abs(points[i].y - args.y);
        if (!best || dy < best.dy) best = { dy, response: a.response };
      });
      if (best) return best.response;
    }
    return null;
  }

  async function smartJumpFromClick(worker, message) {
    let response;
    try {
      const first = await probeJump(worker, message.args);
      if (!first.ok) return workerPost.call(worker, message); // let the app ask itself
      response = first.response;
      if (response?.kind === "source" && !inOpenFile(response)) {
        response = (await nearestOwnText(worker, message.args)) ?? response;
      }
    } catch {
      return workerPost.call(worker, message);
    }
    worker.dispatchEvent(new MessageEvent("message", { data: { tag: "response", id: message.id, response } }));
  }

  Worker.prototype.postMessage = function (message, ...rest) {
    if (message?.tag === "request" && message.name === "render") compilerWorker = this;
    if (
      smartJump &&
      message?.tag === "request" &&
      message.name === "jumpFromClick" &&
      message.args?.kind === "paged" &&
      Number.isFinite(message.args.x) &&
      Number.isFinite(message.args.y) &&
      !(Date.now() - lastClick.time < 2000 && lastClick.modified)
    ) {
      smartJumpFromClick(this, message);
      return;
    }
    return workerPost.call(this, message, ...rest);
  };

  // --- View → Show cursor paragraph in preview -------------------------------
  // A bar beside the preview marks the paragraph that holds the editor's cursor
  // (the lines between blank lines around it). The worker answers
  //   {name: "jumpFromCursor", args: {path, cursor}}
  // with [{kind: "paged", index, x, y}]: the start (baseline, pt) of the text
  // node at that offset, or nothing for code. Asking it for every word of the
  // paragraph gives the lines it covers. The last node may wrap onto more
  // lines, so the lines below are probed with jumpFromClick while they still
  // lead into the paragraph. Page points become panel pixels through the app's
  // own preview controller (positionCoordinates), reached through React. When
  // any piece is missing (no text, HTML preview, app changes) the bar hides.

  const CURSOR_PARA_KEY = "typstext:cursor-paragraph";
  let cursorPara = false;
  try {
    cursorPara = localStorage.getItem(CURSOR_PARA_KEY) === "1";
  } catch {
    // storage unavailable: stays off
  }

  const isEditorContext = (v) => v && typeof v === "object" && typeof v.ui?.get === "function" && v.compiler;

  /** The app's editor context (ui, compiler…), from the preview's React tree. */
  function findEditorContext() {
    // From the preview, else from the editor or the app (preview hidden).
    for (const sel of ['[class*="_preview_"]', ".cm-editor", '[class*="_app_"]']) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const key = Object.keys(el).find((k) => k.startsWith("__reactFiber"));
      for (let f = key ? el[key] : null, n = 0; f && n < 80; f = f.return, n++) {
        for (let d = f.dependencies?.firstContext; d; d = d.next) if (isEditorContext(d.memoizedValue)) return d.memoizedValue;
        for (let s = f.memoizedState, m = 0; s && typeof s === "object" && m < 30; s = s.next, m++)
          if (isEditorContext(s.memoizedState)) return s.memoizedState;
        if (isEditorContext(f.memoizedProps?.value)) return f.memoizedProps.value; // a context provider
      }
    }
    return null;
  }

  /** The app's editor context, found again when the app's root changes (another project). */
  let editorCtxApp = null;
  function editorCtx() {
    const app = document.querySelector('[class*="_app_"]');
    if (!editorContext || app !== editorCtxApp) {
      editorContext = findEditorContext();
      editorCtxApp = app;
    }
    return editorContext;
  }

  let editorContext = null;
  const previewAlive = (pv) => Boolean((pv?.panel ?? pv?.iframe)?.isConnected);

  /** The app's preview controller (paged or HTML), or null. */
  function currentPreview() {
    try {
      let pv = editorContext?.ui.get().preview;
      if (!previewAlive(pv)) {
        editorContext = findEditorContext();
        pv = editorContext?.ui.get().preview;
      }
      return previewAlive(pv) ? pv : null;
    } catch {
      return null;
    }
  }

  function pagedPreview() {
    const pv = currentPreview();
    return pv?.panel && Array.isArray(pv.pages) && typeof pv.positionCoordinates === "function" ? pv : null;
  }

  /** Project path of the file open in the editor, if it is a Typst file. */
  function activeTypstPath() {
    let name = null;
    try {
      const id = editorContext.ui.get().activeFile;
      name = editorContext.compiler.world.files.get().byId.get(id)?.name ?? null;
    } catch {
      name = currentFileName();
    }
    return name && /\.typ$/i.test(name) ? name : null;
  }

  const MAX_PARA_LINES = 40; // around the cursor, for long blocks without blank lines
  const MAX_PARA_PROBES = 400;

  /** Offsets [from, to) of the paragraph around `pos` (null on a blank line). */
  function paragraphAt(doc, pos) {
    const line = doc.lineAt(pos);
    if (!line.text.trim()) return null;
    let first = line;
    let last = line;
    while (first.number > 1 && line.number - first.number < MAX_PARA_LINES) {
      const prev = doc.line(first.number - 1);
      if (!prev.text.trim()) break;
      first = prev;
    }
    while (last.number < doc.lines && last.number - line.number < MAX_PARA_LINES) {
      const next = doc.line(last.number + 1);
      if (!next.text.trim()) break;
      last = next;
    }
    return { from: first.from, to: last.to };
  }

  const samePath = (a, b) => String(a).replace(/^\//, "") === String(b).replace(/^\//, "");

  /**
   * Where the paragraph [from, to) of `path` lies in the preview: per page,
   * {index, x, top, bottom} in pt. Empty if none of it is text.
   */
  async function locateParagraph(worker, doc, path, from, to) {
    const offsets = [];
    for (const m of doc.sliceString(from, to).matchAll(/\S+/g)) {
      offsets.push(from + m.index + (m[0].length > 1 ? 1 : 0)); // inside the word, not on its edge
      if (offsets.length >= MAX_PARA_PROBES) break;
    }
    const answers = await Promise.all(offsets.map((cursor) => askWorker(worker, "jumpFromCursor", { path, cursor })));
    if (answers.some((a) => !a.ok)) return null;

    const pages = new Map();
    for (const { response } of answers) {
      for (const p of Array.isArray(response) ? response : response ? [response] : []) {
        if (p?.kind !== "paged" || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        const g = pages.get(p.index) ?? { index: p.index, x: Infinity, ys: new Set() };
        g.x = Math.min(g.x, p.x);
        g.ys.add(Math.round(p.y * 100) / 100);
        pages.set(p.index, g);
      }
    }
    if (pages.size === 0) return [];

    // Line height: smallest gap between lines of the paragraph (else ~11pt text).
    const allYs = [...new Set([...pages.values()].flatMap((g) => [...g.ys]))].sort((a, b) => a - b);
    let lineHeight = Infinity;
    for (let i = 1; i < allYs.length; i++) if (allYs[i] - allYs[i - 1] >= 4) lineHeight = Math.min(lineHeight, allYs[i] - allYs[i - 1]);
    if (!Number.isFinite(lineHeight) || lineHeight > 40) lineHeight = 14;

    const result = [...pages.values()]
      .sort((a, b) => a.index - b.index)
      .map((g) => ({ index: g.index, x: g.x, top: Math.min(...g.ys), bottom: Math.max(...g.ys) }));

    // The last text node may wrap: follow the lines below while they are ours.
    const last = result[result.length - 1];
    for (let k = 0; k < 30; k++) {
      const y = last.bottom + lineHeight;
      const a = await probeJump(worker, { kind: "paged", index: last.index, x: last.x + 1, y: y - lineHeight * 0.25 });
      const r = a.ok ? a.response : null;
      if (r?.kind !== "source" || r.package || !samePath(r.path, path) || r.pos < from || r.pos > to) break;
      last.bottom = y;
    }
    for (const g of result) {
      g.top -= lineHeight * 0.8;
      g.bottom += lineHeight * 0.3;
    }
    return result;
  }

  // The bar sits at a fixed distance from the preview's left edge (not the
  // page's), soft and blurred so it never reads as part of the document.
  const PARA_BAR_INSET = 5; // px from the preview's visible left edge
  const paraBars = [];
  let paraScrollPanel = null;

  function placeBarsHorizontally() {
    const left = `${(paraScrollPanel?.scrollLeft ?? 0) + PARA_BAR_INSET}px`;
    for (const bar of paraBars) bar.style.left = left;
  }

  function showParagraphBars(pv, spans) {
    spans = spans ?? [];
    while (paraBars.length < spans.length) {
      const bar = document.createElement("div");
      bar.setAttribute(ATTR, "cursor-paragraph");
      Object.assign(bar.style, {
        position: "absolute",
        width: "4px",
        borderRadius: "4px",
        background: "rgba(96, 150, 255, 0.45)",
        filter: "blur(0.6px)",
        pointerEvents: "none",
        zIndex: "5",
        transition: "top 120ms ease-out, height 120ms ease-out",
      });
      paraBars.push(bar);
    }
    // Follow the preview's horizontal scroll (zoomed-in pages).
    if (pv && paraScrollPanel !== pv.panel) {
      paraScrollPanel?.removeEventListener("scroll", placeBarsHorizontally);
      paraScrollPanel = pv.panel;
      paraScrollPanel.addEventListener("scroll", placeBarsHorizontally, { passive: true });
    }
    paraBars.forEach((bar, i) => {
      const s = spans[i];
      const a = s && pv?.positionCoordinates({ kind: "paged", index: s.index, x: s.x, y: s.top });
      const b = s && pv?.positionCoordinates({ kind: "paged", index: s.index, x: s.x, y: s.bottom });
      if (!a || !b) {
        bar.style.display = "none";
        return;
      }
      if (bar.parentElement !== pv.panel) pv.panel.appendChild(bar);
      bar.style.top = `${a.top}px`;
      bar.style.height = `${Math.max(4, b.top - a.top)}px`;
      bar.style.display = "block";
    });
    placeBarsHorizontally();
  }

  let paraTimer = null;
  let paraState = "";
  let paraSeq = 0;

  async function updateCursorParagraph() {
    if (document.hidden) return;
    const pv = pagedPreview();
    const view = getEditorView();
    const path = pv && view && activeTypstPath();
    const worker = compilerWorker;
    const para = path && worker ? paragraphAt(view.state.doc, view.state.selection.main.head) : null;
    if (!para) {
      paraState = "";
      paraSeq++;
      return showParagraphBars(pv, []);
    }
    // Recompute only when something that moves the bar changed.
    const state = [path, para.from, para.to, +pv.lastPages || 0, pv.zoomLevel, pv.panel.clientWidth, pv.pages.length].join("|");
    if (state === paraState) return;
    paraState = state;
    const seq = ++paraSeq;
    let spans = null;
    try {
      spans = await locateParagraph(worker, view.state.doc, path, para.from, para.to);
    } catch {
      spans = null;
    }
    if (seq !== paraSeq) return; // a newer update is on its way
    if (spans === null) paraState = ""; // worker busy or gone: try again next tick
    showParagraphBars(pv, spans);
  }

  function setCursorPara(value, { announce = true } = {}) {
    cursorPara = value;
    if (announce) {
      try {
        localStorage.setItem(CURSOR_PARA_KEY, value ? "1" : "0");
      } catch {
        // lasts until the page is reloaded
      }
      toast(value ? "The preview now marks the paragraph where your cursor is." : "Cursor paragraph mark hidden.", "info");
    }
    clearInterval(paraTimer);
    paraTimer = null;
    paraState = "";
    paraSeq++;
    if (value) paraTimer = setInterval(updateCursorParagraph, 150);
    else showParagraphBars(null, []);
  }
  if (cursorPara) setCursorPara(true, { announce: false });

  // --- Scroll on type, made reliable -----------------------------------------
  // After each compilation the preview calls scrollToCursor({ifEditedSince}).
  // The app then scrolls only if its edit tracker saw an insertion ending
  // exactly at the cursor of the editor it registered for the file. So
  // deleting, replacing a selection, accepting a completion, auto-closed
  // brackets or dead-key accents don't scroll, and nothing does when the
  // registered editor is stale. When the user edited since the previous
  // compilation, this asks the same questions with the cursor of the live
  // editor and scrolls through the app's own methods (same safe zone, same
  // smooth scroll). Without a recent local edit, or if any of those methods
  // is missing, the app's own logic runs untouched, so a fix in Typst simply
  // takes over.

  let lastLocalEdit = 0;
  function noteLocalEdit(e) {
    const view = viewFrom(e.target);
    if (!view) return;
    const before = view.state.doc;
    setTimeout(() => {
      if (view.state.doc !== before) lastLocalEdit = Date.now();
    }, 20);
  }
  for (const type of ["keydown", "input", "compositionend", "paste", "cut", "drop"])
    document.addEventListener(type, noteLocalEdit, true);

  async function scrollToLiveCursor(pv) {
    if (
      pv.ctx?.settings?.get?.().scrollOnType !== true ||
      typeof pv.core?.jumpFromCursor !== "function" ||
      typeof pv.filterPositions !== "function" ||
      typeof pv.scrollToPositions !== "function"
    )
      return false;
    const view = getEditorView();
    const path = activeTypstPath();
    if (!view?.dom?.isConnected || !path) return false;
    const found = await pv.core.jumpFromCursor(path, view.state.selection.main.head);
    const positions = (Array.isArray(found) ? found : found ? [found] : []).filter((p) => pv.filterPositions(p));
    if (positions.length === 0) return false;
    await pv.scrollToPositions(positions, false);
    return true;
  }

  const SCROLL_FIX = Symbol("typstext-scroll-on-type");
  function patchScrollOnType() {
    const pv = currentPreview();
    if (!pv || pv[SCROLL_FIX] || typeof pv.scrollToCursor !== "function") return;
    pv[SCROLL_FIX] = true;
    const original = pv.scrollToCursor;
    pv.scrollToCursor = function (options, ...rest) {
      const since = options?.ifEditedSince;
      if (!(since instanceof Date) || options.highlight || lastLocalEdit < since.getTime())
        return original.call(this, options, ...rest);
      return scrollToLiveCursor(this).then(
        (done) => (done ? undefined : original.call(this, options, ...rest)),
        () => original.call(this, options, ...rest),
      );
    };
  }
  setInterval(patchScrollOnType, 1000);

  // --- View → Smooth page loading in preview -----------------------------------
  // The paged preview (RenderView) paints only the pages determineVisibleRange()
  // returns, with no margin, so a page starts rendering when it is already on
  // screen: it flashes in. To paint it, it takes a free canvas from a pool
  // (getFreeCanvas) and moves it into the page while the worker renders, so
  // until then the page shows whatever page that canvas held before.
  // When enabled, on the controller instance:
  //  - determineVisibleRange() also takes about a screen ahead in the scroll
  //    direction (a quarter behind), measured from the page divs in the DOM
  //    rather than the app's DEFAULT_GAP sum (no margin while in
  //    determineZoomLevel(), whose first page is the one it fits). Compact
  //    layout also uses this DOM measure, even with this option off: it is
  //    what lets it narrow the gap between pages.
  //  - a canvas from getFreeCanvas() is hidden until its draw(), and the page
  //    shows a loading placeholder instead.
  // Anything missing (the app changed) leaves the preview untouched.

  const SMOOTH_PREVIEW_KEY = "typstext:smooth-preview";
  const SMOOTH_PREVIEW_ATTR = `${ATTR}-smooth-preview`;
  const STALE_ATTR = `${ATTR}-stale`; // canvas moved to a page and not drawn yet
  const sheet = '[class*="_paperSheet_"]';
  const SMOOTH_PREVIEW_CSS = `
@keyframes ${ATTR}-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
html[${SMOOTH_PREVIEW_ATTR}] ${sheet} > canvas[${STALE_ATTR}] { visibility: hidden !important; }
html[${SMOOTH_PREVIEW_ATTR}] ${sheet}:has(> canvas[${STALE_ATTR}]),
html[${SMOOTH_PREVIEW_ATTR}] ${sheet}:not(:has(> canvas)) {
  background: linear-gradient(100deg, #fff 35%, #eceef2 50%, #fff 65%) 0 0 / 300% 100% #fff !important;
  animation: ${ATTR}-shimmer 1.4s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  html[${SMOOTH_PREVIEW_ATTR}] ${sheet}:has(> canvas[${STALE_ATTR}]),
  html[${SMOOTH_PREVIEW_ATTR}] ${sheet}:not(:has(> canvas)) { animation: none; background: #f3f4f6 !important; }
}
`;

  // Battery saver: while on, it overrides a few options without changing what
  // the user set for them. Off, on, or "auto": on while the computer runs on
  // battery (Battery Status API, navigator.getBattery(); no permission).
  const BATTERY_KEY = "typstext:battery-saver";
  let batteryMode = "off";
  try {
    const stored = localStorage.getItem(BATTERY_KEY);
    batteryMode = stored === "1" || stored === "on" ? "on" : stored === "auto" ? "auto" : "off";
  } catch {
    // storage unavailable: off
  }
  let unplugged = false; // known only once getBattery() answers
  let battery = false; // Battery saver in effect now
  const batteryActive = () => batteryMode === "on" || (batteryMode === "auto" && unplugged);
  battery = batteryActive();
  const batterySaver = () => battery;
  const BATTERY_HINT = "Off while Battery saver is on (View menu)";

  let smoothPreview = true;
  /** Page pre-loading as it applies now: off in Battery saver. */
  const smoothOn = () => smoothPreview && !battery;
  try {
    smoothPreview = localStorage.getItem(SMOOTH_PREVIEW_KEY) !== "0";
  } catch {
    // storage unavailable: stays on
  }

  function applySmoothPreview(value, save = true) {
    smoothPreview = value;
    if (!document.getElementById(`${ATTR}-smooth-preview-css`)) {
      const style = document.createElement("style");
      style.id = `${ATTR}-smooth-preview-css`;
      style.textContent = SMOOTH_PREVIEW_CSS;
      document.head.appendChild(style);
    }
    document.documentElement.toggleAttribute(SMOOTH_PREVIEW_ATTR, smoothOn());
    if (save) {
      try {
        localStorage.setItem(SMOOTH_PREVIEW_KEY, value ? "1" : "0");
      } catch {
        // lasts until the page is reloaded
      }
    }
    // Repaint with the new range (render() reads it again).
    try {
      pagedPreview()?.render?.();
    } catch {
      // the next scroll repaints
    }
  }
  applySmoothPreview(smoothPreview, false);

  /**
   * [first, end) of the pages on screen, measured in the DOM, plus a margin in
   * the scroll direction when `margin` is set.
   */
  function lookaheadRange(pv, state, margin) {
    const { panel, pages } = pv;
    const top = panel.scrollTop;
    const height = panel.clientHeight;
    if (top !== state.lastTop) {
      state.down = top > state.lastTop;
      state.lastTop = top;
    }
    const ahead = margin ? Math.max(height, 400) : 0;
    const behind = margin ? Math.max(height / 4, 150) : 0;
    const from = top - (state.down ? behind : ahead);
    const to = top + height + (state.down ? ahead : behind);
    let first = -1;
    let end = pages.length;
    for (let i = 0; i < pages.length; i++) {
      const div = pages[i].div;
      if (div.offsetParent !== panel) throw new Error("unexpected layout");
      const pageTop = div.offsetTop;
      if (pageTop > to) {
        end = i;
        break;
      }
      if (first < 0 && pageTop + div.offsetHeight > from) first = i;
    }
    return [Math.max(first, 0), end];
  }

  const DRAW_PATCH = Symbol("typstext-draw");
  function hideUntilDrawn(canvas) {
    const el = canvas?.element;
    if (!(el instanceof HTMLCanvasElement) || typeof canvas.draw !== "function") return;
    el.setAttribute(STALE_ATTR, "");
    if (canvas[DRAW_PATCH]) return;
    canvas[DRAW_PATCH] = true;
    const draw = canvas.draw;
    canvas.draw = function (...args) {
      try {
        return draw.apply(this, args);
      } finally {
        this.element?.removeAttribute(STALE_ATTR);
      }
    };
  }

  // The patch goes on the controller's prototype (RenderView.prototype), so a
  // preview the app creates later (reopened, another layout) is patched from
  // its first render. Patched on the instance alone, a new controller drew
  // its first pages unpatched until the next check, and those recycled
  // canvases showed the page they held before: the wrong page for a moment.
  const SMOOTH_PATCH = Symbol("typstext-smooth-preview");
  const pageLoadingState = new WeakMap(); // controller → {lastTop, down, inZoom}
  let prototypePatched = false;

  function loadingState(pv) {
    let state = pageLoadingState.get(pv);
    if (!state) {
      state = { lastTop: pv.panel?.scrollTop ?? 0, down: true, inZoom: false };
      pageLoadingState.set(pv, state);
    }
    return state;
  }

  function patchPageLoading() {
    const pv = pagedPreview();
    // Compact layout narrows the page gap only while this patch is in place.
    const patched = prototypePatched || Boolean(pv && (pv[SMOOTH_PATCH] || installPageLoading(pv)));
    document.documentElement.toggleAttribute(`${ATTR}-range-patched`, patched);
  }

  /** Patches the preview controller; false if it is not the shape we expect. */
  function installPageLoading(pv) {
    const names = ["determineVisibleRange", "determineZoomLevel", "getFreeCanvas"];
    if (!names.every((n) => typeof pv[n] === "function") || !(pv.panel instanceof HTMLElement)) return false;
    // The class's own methods: patch the prototype. Else (the app changed) the instance.
    const proto = Object.getPrototypeOf(pv);
    const onProto = proto && proto !== Object.prototype && names.every((n) => Object.hasOwn(proto, n) && !Object.hasOwn(pv, n));
    const target = onProto ? proto : pv;
    const { determineVisibleRange: range, determineZoomLevel: zoom, getFreeCanvas: freeCanvas } = target;
    target[SMOOTH_PATCH] = true;
    if (onProto) prototypePatched = true;
    target.determineZoomLevel = function (...args) {
      const state = loadingState(this);
      state.inZoom = true;
      try {
        return zoom.apply(this, args);
      } finally {
        state.inZoom = false;
      }
    };
    // Measured in the DOM whenever the compact gap may be on; the margin only
    // with smooth loading, and never for the zoom (it fits the first page).
    target.determineVisibleRange = function (...args) {
      lowerResolution(this);
      if (!(smoothOn() || compact) || !Array.isArray(this.pages) || !(this.panel instanceof HTMLElement))
        return range.apply(this, args);
      try {
        const state = loadingState(this);
        return lookaheadRange(this, state, smoothOn() && !state.inZoom);
      } catch {
        return range.apply(this, args);
      }
    };
    target.getFreeCanvas = function (...args) {
      const canvas = freeCanvas.apply(this, args);
      if (smoothOn()) hideUntilDrawn(canvas);
      return canvas;
    };
    pv.render?.(); // paint the margin of the preview that is already open
    return true;
  }
  // Often until the first preview is patched (its first pages are drawn
  // meanwhile); after that, new previews come patched.
  setInterval(() => {
    if (!prototypePatched) patchPageLoading();
  }, 200);
  setInterval(() => {
    if (prototypePatched) patchPageLoading();
  }, 2000);

  // Double-click in the editor: besides selecting the word (CodeMirror), show
  // that point in the preview, like the editor toolbar's "Scroll preview to
  // cursor position" button (the app's own method: smooth scroll + flash).
  // View → Double-click shows it in preview (off by default).
  const DBLCLICK_KEY = "typstext:dblclick-preview";
  let dblclickPreview = false;
  try {
    dblclickPreview = localStorage.getItem(DBLCLICK_KEY) === "1";
  } catch {
    // storage unavailable: stays off
  }

  function setDblclickPreview(value) {
    dblclickPreview = value;
    try {
      localStorage.setItem(DBLCLICK_KEY, value ? "1" : "0");
    } catch {
      // lasts until the page is reloaded
    }
    toast(
      value ? "Double-click a word in the editor to see it in the preview." : "Double-click in the editor only selects again.",
      "info",
    );
  }

  /**
   * Typst's own "Scroll preview to cursor position" button of the editor that
   * holds `el` (the nearest one, with split editors). Null if the toolbar is
   * hidden: then its action is called directly.
   */
  function scrollToCursorButton(el) {
    return editorToolbarButton(el, "Scroll preview to cursor position");
  }

  /** The button of the editor toolbar (nearest to `el`) with this aria-label, or null. */
  function editorToolbarButton(el, label) {
    const selector = `button[aria-label="${label}"]`;
    for (let node = el.closest(".cm-editor"); node && node !== document.body; node = node.parentElement) {
      const button = node.querySelector(selector);
      if (button) return button;
    }
    return null;
  }

  document.addEventListener(
    "dblclick",
    (e) => {
      if (!dblclickPreview || e.button !== 0 || !viewFrom(e.target)) return;
      const button = scrollToCursorButton(e.target);
      const pv = button ? null : currentPreview();
      if (!button && (!pv || !activeTypstPath())) return;
      setTimeout(() => {
        try {
          if (button) button.click();
          else pv.scrollToCursor?.({ highlight: true })?.catch?.(() => {});
        } catch {
          // the app changed: the double-click just selects, as always
        }
      }, 0);
    },
    true,
  );

  // --- View → Zen mode ----------------------------------------------------------
  // Only the editor and, if it is shown, the preview, in full screen: no menu
  // bar, side rail, side panel or toolbars. Only CSS (scoped by an attribute on
  // <html>) plus the Fullscreen API. Esc (or leaving full screen) exits, and
  // so does a bar that drops from the top edge when the pointer reaches it.
  // Not remembered: full screen needs a click or a key press to start.

  const ZEN_ATTR = `${ATTR}-zen`;
  const ZEN = `html[${ZEN_ATTR}][${ZEN_ATTR}]`; // doubled: wins over Compact layout's rules
  const ZEN_CSS = `
${ZEN} [class*="_app_"]:has(> header[class*="_infobar_"]) {
  grid-template-columns: 0 minmax(0, 1fr) !important;
  grid-template-rows: 0 minmax(0, 1fr) !important;
  margin: 0 !important;
  padding: 0 !important;
  gap: 0 !important;
}
${ZEN} [class*="_app_"] > header[class*="_infobar_"],
${ZEN} [class*="_app_"] > ${rail} { display: none !important; }
/* The outer splitter holds the side panel (Files, Outline…) and the panes. */
${ZEN} [class*="_mainArea_"] {
  grid-template-columns: minmax(0, 1fr) !important;
  grid-template-rows: minmax(0, 1fr) !important;
  margin: 0 !important;
  border-radius: 0 !important;
}
${ZEN} [class*="_mainArea_"] > :not(:has([class*="_activePane_"])) { display: none !important; }
${ZEN} [class*="_activePane_"], ${ZEN} [class*="_previewPane_"] { grid-template-rows: minmax(0, 1fr) !important; }
${ZEN} [class*="_activePane_"] > [class*="_toolbar_"],
${ZEN} [class*="_previewPane_"] > [class*="_toolbar_"] { display: none !important; }
`;
  const ZEN_EDGE = 4; // px from the top that bring the exit bar down

  let zen = false;
  let zenFullscreen = false; // full screen was entered by zen mode
  let zenBar = null;

  function makeZenBar() {
    const c = uiColors();
    const bar = h(
      "div",
      {
        [ATTR]: "zen-bar",
        role: "button",
        tabIndex: -1,
        title: "Exit zen mode",
        onclick: () => setZen(false),
        style: {
          position: "fixed",
          top: "0",
          left: "50%",
          transform: "translate(-50%, -120%)",
          transition: "transform 140ms ease-out",
          zIndex: "2147483645",
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "7px 16px",
          background: c.bg,
          color: c.fg,
          border: `1px solid ${c.line}`,
          borderTop: "none",
          borderRadius: "0 0 8px 8px",
          boxShadow: "0 6px 20px rgba(0,0,0,.25)",
          font: "13px/1.4 system-ui, sans-serif",
          cursor: "pointer",
          userSelect: "none",
        },
      },
      h("span", { style: { fontWeight: "600" } }, "Exit zen mode"),
      h("span", { style: { color: c.muted } }, "Esc"),
    );
    bar.addEventListener("pointerleave", () => showZenBar(false));
    return bar;
  }

  function showZenBar(show) {
    if (zenBar) zenBar.style.transform = show ? "translate(-50%, 0)" : "translate(-50%, -120%)";
  }

  function setZen(value) {
    if (value === zen || (value && currentProjectId() === null)) return;
    zen = value;
    if (!document.getElementById(`${ATTR}-zen-css`)) {
      const style = document.createElement("style");
      style.id = `${ATTR}-zen-css`;
      style.textContent = ZEN_CSS;
      document.head.appendChild(style);
    }
    document.documentElement.toggleAttribute(ZEN_ATTR, zen);
    if (zen) {
      zenBar = makeZenBar();
      document.body.appendChild(zenBar);
      const root = document.documentElement;
      if (!document.fullscreenElement && typeof root.requestFullscreen === "function") {
        root
          .requestFullscreen({ navigationUI: "hide" })
          .then(() => (zenFullscreen = zen))
          .catch(() => {}); // refused: zen without full screen, Esc still exits
      }
      toast("Zen mode. Press Esc, or move the pointer to the top edge, to exit.", "info", 2500);
    } else {
      zenBar?.remove();
      zenBar = null;
      if (zenFullscreen && document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {});
      zenFullscreen = false;
    }
    getEditorView()?.focus();
  }

  // Esc in full screen is the browser's: it leaves full screen, and zen with it.
  document.addEventListener("fullscreenchange", () => {
    if (zen && zenFullscreen && !document.fullscreenElement) {
      zenFullscreen = false;
      setZen(false);
    }
  });

  // Esc without full screen. Not when something used it first (closing the
  // autocompletion or the search panel) or a menu or dialog is open.
  window.addEventListener("keydown", (e) => {
    if (!zen || e.key !== "Escape" || e.defaultPrevented) return;
    if (document.querySelector('[role="dialog"], [aria-modal="true"], [class*="_contextMenu_"]')) return;
    setZen(false);
  });

  document.addEventListener(
    "keydown",
    (e) => {
      if (!(e.shiftKey && e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyZ")) return;
      if (!zen && currentProjectId() === null) return;
      e.preventDefault();
      e.stopPropagation();
      setZen(!zen);
    },
    true,
  );

  document.addEventListener(
    "pointermove",
    (e) => {
      if (!zenBar) return;
      if (e.clientY <= ZEN_EDGE) showZenBar(true);
      else if (e.clientY > zenBar.getBoundingClientRect().bottom + 24) showZenBar(false);
    },
    { passive: true },
  );

  // Leaving the project (the app changes page without reloading) ends zen mode.
  setInterval(() => {
    if (zen && currentProjectId() === null) setZen(false);
  }, 1000);

  // --- View → Floating outline ---------------------------------------------------
  // The document's headings over the document, as in Google Docs: folded, a
  // column of short dashes (one per heading, shorter when deeper) at the top
  // left of the preview; under the pointer it unfolds into the list. A click
  // does what Typst's Outline panel does: preview.scrollToOutlineEntry() and
  // the editor's cursor to the heading. It sits on the pane, not on the app's
  // frame, so it stays where it is in zen mode; with the preview hidden it
  // goes to the top right of the editor. The headings come from the compiler
  // (compiler.core.onOutline, as the panel's), so they include those of
  // included files. Subscribed only while the option is on.

  const OUTLINE_KEY = "typstext:floating-outline";
  const OUTLINE_ATTR = `${ATTR}-outline`;
  let floatingOutline = false;
  try {
    floatingOutline = localStorage.getItem(OUTLINE_KEY) === "1";
  } catch {
    // storage unavailable: stays off
  }

  const outline = {
    ctx: null, // editor context we are subscribed to
    cb: null,
    entries: [], // [{title, level, source: {path, range}, position}]
    box: null,
    expanded: false,
    collapseTimer: 0,
    rendered: null, // what the box shows, to rebuild only on change
  };

  function subscribeOutline() {
    const ctx = editorCtx();
    if (ctx === outline.ctx) return;
    unsubscribeOutline();
    const core = ctx?.compiler?.core;
    if (typeof core?.onOutline !== "function" || typeof core.offOutline !== "function") return;
    const cb = (e) => {
      outline.entries = Array.isArray(e?.entries) ? e.entries.filter((x) => x && typeof x.title === "string") : [];
      renderOutline();
    };
    try {
      core.onOutline(cb);
    } catch {
      return;
    }
    outline.ctx = ctx;
    outline.cb = cb;
  }

  function unsubscribeOutline() {
    try {
      outline.ctx?.compiler.core.offOutline(outline.cb);
    } catch {
      // the context is gone
    }
    outline.ctx = null;
    outline.cb = null;
    outline.entries = [];
  }

  /** Pane that holds the outline: the preview's (left) or, without it, the editor's (right). */
  function outlineHost() {
    const preview = document.querySelector('[class*="_previewPane_"]');
    if (preview?.offsetParent && preview.querySelector('[class*="_preview_"]')) return { pane: preview, side: "left" };
    const editor = document.querySelector('[class*="_activePane_"]');
    if (editor?.offsetParent) return { pane: editor, side: "right" };
    return null;
  }

  /** Index of the heading the reader is in: by the preview's scroll, else by the editor's cursor. */
  function currentOutlineIndex(side) {
    const entries = outline.entries;
    let cur = -1;
    const pv = side === "left" ? pagedPreview() : null;
    if (pv) {
      const mark = pv.panel.scrollTop + pv.panel.clientHeight / 3;
      entries.forEach((e, i) => {
        const p = e.position?.kind === "paged" ? pv.positionCoordinates(e.position) : null;
        if (p && p.top <= mark) cur = i;
      });
      return cur;
    }
    const view = getEditorView();
    const path = activeTypstPath();
    if (!view || !path) return -1;
    const head = view.state.selection.main.head;
    entries.forEach((e, i) => {
      if (e.source && samePath(e.source.path, path) && e.source.range?.start <= head) cur = i;
    });
    return cur;
  }

  /**
   * The app's scrollToOutlineEntry() without its smooth scroll: the same
   * target (the heading's top, half a page gap above it; moved sideways only
   * when it is out of view), reached at once.
   */
  function jumpPreviewTo(pv, position) {
    const ready = ["positionCoordinates", "scrollTo", "scale", "outOfSafeX", "render"].every((m) => typeof pv[m] === "function");
    if (!ready || position.kind === "html" || !pv.panel) return pv.scrollToOutlineEntry(position);
    const at = pv.positionCoordinates(position);
    if (!at) return;
    const top = Math.max(0, at.top - pv.scale((pv.gap ?? 0) / 2));
    const left = pv.outOfSafeX(at.left) ? at.left - pv.panel.clientWidth * 0.1 : pv.panel.scrollLeft;
    pv.scrollTo(left, top, false);
    pv.render();
  }

  function jumpToOutlineEntry(entry) {
    const pv = currentPreview();
    try {
      if (entry.position && typeof pv?.scrollToOutlineEntry === "function") jumpPreviewTo(pv, entry.position);
    } catch {
      // the preview stays where it is
    }
    const view = getEditorView();
    const start = entry.source?.range?.start;
    if (!view || !Number.isFinite(start)) return;
    const path = activeTypstPath();
    if (!path || !samePath(entry.source.path, path)) {
      if (!pv) toast(`“${entry.title}” is in ${entry.source.path}.`, "info");
      return; // in another file: the preview shows it
    }
    const pos = Math.min(start, view.state.doc.length);
    const scroll = view.constructor.scrollIntoView;
    view.dispatch(
      typeof scroll === "function"
        ? { selection: { anchor: pos }, effects: scroll(pos, { y: "start", yMargin: 48 }) }
        : { selection: { anchor: pos }, scrollIntoView: true },
    );
    view.focus();
  }

  function removeOutlineBox() {
    outline.box?.remove();
    outline.box = null;
    outline.rendered = null;
    outline.expanded = false;
  }

  function renderOutline() {
    if (!floatingOutline || currentProjectId() === null) return removeOutlineBox();
    const host = outlineHost();
    const entries = outline.entries;
    if (!host || !entries.length) return removeOutlineBox();

    let box = outline.box;
    if (!box) {
      box = outline.box = h("div", {
        [ATTR]: "floating-outline",
        role: "navigation",
        "aria-label": "Document outline",
        style: { position: "absolute", zIndex: "6", userSelect: "none" },
      });
      // A drag over it selects nothing (nor starts a selection in the page behind).
      box.addEventListener("mousedown", (e) => {
        if (e.detail > 1) e.preventDefault(); // double/triple click: no word selection
      });
      box.addEventListener("mouseenter", () => {
        clearTimeout(outline.collapseTimer);
        if (!outline.expanded) {
          outline.expanded = true;
          renderOutline();
        }
      });
      box.addEventListener("mouseleave", () => {
        clearTimeout(outline.collapseTimer);
        outline.collapseTimer = setTimeout(() => {
          outline.expanded = false;
          renderOutline();
        }, 300);
      });
    }
    if (box.parentElement !== host.pane) host.pane.appendChild(box);

    // Below the pane's toolbar when it shows (not in zen mode).
    const toolbar = host.pane.querySelector(':scope > [class*="_toolbar_"]');
    const top = (toolbar?.offsetParent ? toolbar.offsetHeight : 0) + 10;
    // With display scaling (125 %…) a CSS pixel is not a whole device pixel:
    // the dashes would come out 2 or 3 device pixels thick depending on where
    // each one falls. Sizes are whole device pixels, and the box starts on one.
    const dpr = window.devicePixelRatio || 1;
    const dev = (px) => Math.max(1, Math.round(px * dpr)) / dpr;
    box.style.top = `${top}px`;
    const y = box.getBoundingClientRect().top * dpr;
    const snappedTop = top + (Math.round(y) - y) / dpr;
    Object.assign(box.style, {
      top: `${snappedTop}px`,
      left: host.side === "left" ? "14px" : "auto",
      right: host.side === "right" ? "18px" : "auto",
    });
    const maxHeight = Math.max(80, host.pane.clientHeight - top - 24); // scrolls past this

    const cur = currentOutlineIndex(host.side);
    const dark = isDarkUi();
    const r = outline.rendered;
    if (
      r &&
      r.entries === entries &&
      r.cur === cur &&
      r.expanded === outline.expanded &&
      r.side === host.side &&
      r.dark === dark &&
      r.dpr === dpr &&
      r.maxHeight === maxHeight
    )
      return;
    outline.rendered = { entries, cur, expanded: outline.expanded, side: host.side, dark, dpr, maxHeight };

    const c = uiColors();
    if (!outline.expanded) {
      // Right edges aligned; each level starts further right (its indentation).
      const DASH = 18; // px, level 1
      const INDENT = 3; // px per level
      const gap = entries.length > 40 ? 2 : 3;
      const dashes = entries.map((e, i) => {
        const depth = Math.min(Math.max(1, e.level), 5) - 1;
        return h("div", {
          style: {
            flex: "none",
            height: `${dev(2)}px`,
            width: `${DASH - depth * INDENT}px`,
            borderRadius: "1px",
            background: i === cur ? c.accent : dark ? "#d4d4de" : "#4a4a56",
            opacity: i === cur ? "1" : dark ? "0.7" : "0.4", // fainter in light mode, so the current one stands out
          },
        });
      });
      const column = h(
        "div",
        {
          title: "Outline",
          style: {
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: `${dev(gap)}px`,
            padding: `${dev(5)}px 6px`,
            maxHeight: `${maxHeight}px`,
            overflowY: "auto",
            scrollbarWidth: "none",
            boxSizing: "border-box",
            cursor: "pointer",
            // Readable over any page (a coloured cover, a dark one…).
            background: dark ? "rgba(92, 92, 108, 0.55)" : "rgba(206, 208, 216, 0.8)",
            backdropFilter: "blur(3px)",
            borderRadius: "5px",
          },
        },
        dashes,
      );
      box.replaceChildren(column);
      // Too tall for the pane: it scrolls, keeping the current heading in sight.
      if (cur >= 0 && column.scrollHeight > column.clientHeight) {
        column.scrollTop = Math.round((dashes[cur].offsetTop - column.clientHeight / 2) * dpr) / dpr;
      }
      return;
    }

    const oldList = box.querySelector(`[${ATTR}="outline-list"]`);
    const keepScroll = oldList ? oldList.scrollTop : null;
    const curBg = dark ? "rgba(90, 160, 255, 0.14)" : "rgba(29, 99, 216, 0.08)";
    const hoverBg = dark ? "rgba(255, 255, 255, 0.06)" : "rgba(0, 0, 0, 0.05)";
    const rows = entries.map((e, i) => {
      const row = h(
        "div",
        {
          role: "link",
          tabIndex: 0,
          title: e.source?.path ? `${e.title} — ${e.source.path}` : e.title,
          style: {
            padding: `4px 14px 4px ${14 + (Math.max(1, e.level) - 1) * 14}px`,
            cursor: "pointer",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            fontWeight: e.level === 1 ? "600" : "400",
            color: i === cur ? c.accent : c.fg,
            background: i === cur ? curBg : "transparent",
          },
          onclick: () => jumpToOutlineEntry(e),
          onkeydown: (ev) => {
            if (ev.key === "Enter") jumpToOutlineEntry(e);
          },
        },
        e.title,
      );
      row.addEventListener("mouseenter", () => {
        if (i !== cur) row.style.background = hoverBg;
      });
      row.addEventListener("mouseleave", () => {
        row.style.background = i === cur ? curBg : "transparent";
      });
      return row;
    });
    const list = h(
      "div",
      {
        [ATTR]: "outline-list",
        style: {
          background: c.bg,
          color: c.fg,
          border: `1px solid ${c.line}`,
          borderRadius: "8px",
          boxShadow: "0 8px 28px rgba(0,0,0,.28)",
          padding: "6px 0",
          width: `${Math.min(320, host.pane.clientWidth - 40)}px`,
          maxHeight: `${maxHeight}px`,
          overflowY: "auto",
          font: "13px/1.35 system-ui, sans-serif",
        },
      },
      h(
        "div",
        { style: { padding: "2px 14px 6px", color: c.muted, fontSize: "11px", letterSpacing: "0.04em", textTransform: "uppercase" } },
        "Outline",
      ),
      rows,
    );
    box.replaceChildren(list);
    if (keepScroll !== null) list.scrollTop = keepScroll;
    else if (cur >= 0) rows[cur].scrollIntoView({ block: "center" });
  }

  function ensureOutlineCss() {
    if (document.getElementById(`${ATTR}-outline-css`)) return;
    const style = document.createElement("style");
    style.id = `${ATTR}-outline-css`;
    // The box is placed in the pane: make the pane its containing block.
    style.textContent = `html[${OUTLINE_ATTR}] [class*="_previewPane_"], html[${OUTLINE_ATTR}] [class*="_activePane_"] { position: relative; }`;
    document.head.appendChild(style);
  }

  function setFloatingOutline(value, { announce = true } = {}) {
    floatingOutline = value;
    if (announce) {
      try {
        localStorage.setItem(OUTLINE_KEY, value ? "1" : "0");
      } catch {
        // lasts until the page is reloaded
      }
      toast(value ? "Outline floating over the document: hover the dashes at its top left." : "Floating outline hidden.", "info");
    }
    ensureOutlineCss();
    document.documentElement.toggleAttribute(OUTLINE_ATTR, value);
    if (value) {
      subscribeOutline();
      renderOutline();
    } else {
      unsubscribeOutline();
      removeOutlineBox();
    }
  }
  if (floatingOutline) setFloatingOutline(true, { announce: false });

  // Follows the scroll, the cursor, the panes (preview shown or hidden, zen…) and other projects.
  setInterval(() => {
    if (!floatingOutline) return;
    if (currentProjectId() === null) {
      unsubscribeOutline();
      return removeOutlineBox();
    }
    subscribeOutline();
    renderOutline();
  }, 300);

  // --- View → Editor extras (submenu) -------------------------------------------
  // Additions to the editor, each with its own check. They are CodeMirror 6
  // extensions added to the app's own EditorView: a copy of CodeMirror
  // bundled here would not be recognised by it (instanceof checks), so the
  // classes come from the live editor: EditorView is view.constructor,
  // StateEffect the class of an effect it makes (scrollIntoView), Decoration
  // a base class of the decorations its plugins hold. Once an extra is on,
  // each editor gets one appended configuration (a decorations function and an
  // update listener) that reads the checks; with all of them off it adds
  // nothing. If any class is missing (the app changed) the entries do nothing.

  const EXTRAS_KEY = "typstext:editor-extras";
  const EDITOR_EXTRAS = [
    {
      id: "typewriter",
      label: "Typewriter scrolling",
      hint: "Keeps the line you are writing on in the middle of the editor",
    },
    {
      id: "focus",
      label: "Focus mode",
      hint: "Dims everything but the paragraph where the cursor is (the lines between blank lines)",
    },
    {
      id: "word",
      label: "Highlight word under cursor",
      hint: "Marks the other appearances of the word the cursor is in, without selecting it (Typst already marks those of a selection)",
    },
    {
      id: "trailing",
      label: "Show trailing spaces",
      hint: "Marks spaces and tabs at the end of a line, also on lines with nothing else (not while the cursor is right after them)",
    },
    {
      id: "indent",
      label: "Indent guides",
      hint: "Thin vertical lines at each indentation level",
    },
    {
      id: "brackets",
      label: "Rainbow brackets",
      hint: "Colours (), [] and {} by nesting level; skips comments, strings and raw text",
    },
  ];

  let extras = {};
  try {
    extras = JSON.parse(localStorage.getItem(EXTRAS_KEY) || "{}") ?? {};
  } catch {
    extras = {};
  }
  // Battery saver turns these off for as long as it is on (they redo work on
  // every cursor move); the others are cheap and stay as set.
  const BATTERY_OFF_EXTRAS = new Set(["word", "brackets"]);
  const extraOn = (id) => Boolean(extras[id]) && !(batterySaver() && BATTERY_OFF_EXTRAS.has(id));
  const activeExtras = () => Object.fromEntries(EDITOR_EXTRAS.map((x) => [x.id, extraOn(x.id)]));
  const anyExtra = () => EDITOR_EXTRAS.some((x) => extraOn(x.id));

  const EXTRAS_CSS = `
.cm-line.${ATTR}-dim { opacity: 0.35; transition: opacity 120ms ease-out; }
.${ATTR}-word { background: rgba(110, 150, 255, 0.16); box-shadow: inset 0 0 0 1px rgba(110, 150, 255, 0.45); border-radius: 2px; }
.${ATTR}-trailing { background: rgba(240, 80, 80, 0.38); border-radius: 1px; }
.cm-line.${ATTR}-indent {
  background-image: repeating-linear-gradient(to right, var(--${ATTR}-guide) 0 1px, transparent 1px var(--${ATTR}-unit));
  background-size: var(--${ATTR}-guides) 100%;
  background-repeat: no-repeat;
  background-position: var(--${ATTR}-base, 8px) 0;
  --${ATTR}-guide: rgba(0, 0, 0, 0.13);
}
html[data-theme="dark"] .cm-line.${ATTR}-indent { --${ATTR}-guide: rgba(255, 255, 255, 0.12); }
.${ATTR}-b0, .${ATTR}-b0 * { color: #0431fa !important; }
.${ATTR}-b1, .${ATTR}-b1 * { color: #319331 !important; }
.${ATTR}-b2, .${ATTR}-b2 * { color: #7b3814 !important; }
html[data-theme="dark"] .${ATTR}-b0, html[data-theme="dark"] .${ATTR}-b0 * { color: #ffd700 !important; }
html[data-theme="dark"] .${ATTR}-b1, html[data-theme="dark"] .${ATTR}-b1 * { color: #da70d6 !important; }
html[data-theme="dark"] .${ATTR}-b2, html[data-theme="dark"] .${ATTR}-b2 * { color: #179fff !important; }
`;

  let cmClassesCache = null;

  /** {EditorView, StateEffect, Decoration} of the app's CodeMirror, or null. */
  function cmClasses(view) {
    if (cmClassesCache) return cmClassesCache;
    try {
      const EditorView = view.constructor;
      if (typeof EditorView?.scrollIntoView !== "function" || !EditorView.updateListener?.of || !EditorView.decorations?.of) return null;
      const StateEffect = EditorView.scrollIntoView(0).constructor;
      if (!StateEffect?.appendConfig?.of) return null;
      const fromSet = (set) => {
        const it = set?.iter?.();
        for (let c = it?.value ? Object.getPrototypeOf(it.value).constructor : null; c; c = Object.getPrototypeOf(c)) {
          if (typeof c.mark === "function" && typeof c.line === "function" && typeof c.set === "function") return c;
        }
        return null;
      };
      let Decoration = null;
      for (const p of view.plugins ?? []) if ((Decoration = fromSet(p?.value?.decorations))) break;
      if (!Decoration) {
        for (const d of view.state.facet(EditorView.decorations)) {
          try {
            if ((Decoration = fromSet(typeof d === "function" ? d(view) : d))) break;
          } catch {
            // a source that needs more than the view: next one
          }
        }
      }
      if (!Decoration) return null; // no decoration on screen yet: try again later
      return (cmClassesCache = { EditorView, StateEffect, Decoration });
    } catch {
      return null;
    }
  }

  const extrasViews = new WeakSet();

  function installExtras(view) {
    if (!view?.dom?.isConnected || extrasViews.has(view)) return;
    const cm = cmClasses(view);
    if (!cm) return;
    extrasViews.add(view);
    const cache = { key: null, set: cm.Decoration.none };
    try {
      view.dispatch({
        effects: cm.StateEffect.appendConfig.of([
          cm.EditorView.decorations.of((v) => extrasDecorations(v, cm, cache)),
          cm.EditorView.updateListener.of((update) => typewriterUpdate(update, cm)),
        ]),
      });
    } catch {
      // the editor refused the configuration: it stays as it is
    }
  }

  function installExtrasEverywhere() {
    if (!anyExtra()) return;
    if (!document.getElementById(`${ATTR}-extras-css`)) {
      const style = document.createElement("style");
      style.id = `${ATTR}-extras-css`;
      style.textContent = EXTRAS_CSS;
      document.head.appendChild(style);
    }
    for (const c of document.querySelectorAll(".cm-editor .cm-content")) installExtras(c.cmView?.view);
  }
  setInterval(installExtrasEverywhere, 1000);
  document.addEventListener("focusin", () => installExtrasEverywhere(), true);

  // --- Preview quality, Battery saver, cancelling and pausing the preview -----
  // Typst compiles and draws in workers of this page (WebAssembly), on the
  // user's machine. What can be tuned from here:
  //  - the resolution of the preview: each page is drawn at zoom × the screen's
  //    pixel ratio (render() reads this.window.devicePixelRatio). The Quality /
  //    Balanced / Speed / Draft control on the preview's toolbar draws at 100,
  //    85, 65 or 50 % of it (measured: 30, 12 and 7 ms a page at 1.75×, 1× and
  //    0.5×: below that the gain is small, the fixed cost of a page remains);
  //  - the extension's own work (page pre-loading, cursor paragraph, some editor
  //    extras), off in Battery saver;
  //  - compiling at all: there is no compile call to intercept (the worker
  //    compiles on its own when an edit or setMain arrives), so the compiler is
  //    given an empty main file of its own (holdMain: core.create + setMain,
  //    only in the worker, the project is not touched). Edits still reach it
  //    (it stays in step), nothing of the document is compiled, and
  //    autocomplete, definition and tooltips keep working: without a main file
  //    the compiler rejects them ("no main file was set"). The empty file's own
  //    results (pages, outline, diagnostics) are dropped, so the preview and the
  //    problems keep what the document last gave. A running compilation cannot
  //    be stopped: Cancel restarts the compiler (restartCore(): new workers)
  //    while paused, so the new one does not start again on the same text.
  // The number of threads (navigator.hardwareConcurrency) barely changed the
  // compile times when measured, so it is left alone.

  const RESOLUTION_PATCH = Symbol("typstext-resolution");
  const PREVIEW_QUALITY_KEY = "typstext:preview-quality";
  const PREVIEW_QUALITIES = [
    { id: "quality", label: "Quality", factor: 1, hint: "Pages as sharp as your screen allows (Typst's own)" },
    { id: "balanced", label: "Balanced", factor: 0.85, hint: "Slightly softer pages, a little cheaper to draw" },
    { id: "speed", label: "Speed", factor: 0.65, hint: "Softer pages, cheaper to draw: for long documents or on battery" },
    { id: "draft", label: "Draft", factor: 0.5, hint: "Blurry pages, enough to see the layout: the least work per page" },
  ];
  let previewQuality = "quality";
  try {
    const stored = localStorage.getItem(PREVIEW_QUALITY_KEY);
    if (PREVIEW_QUALITIES.some((q) => q.id === stored)) previewQuality = stored;
  } catch {
    // storage unavailable: quality
  }
  /** The level in use: Battery saver fixes it at Speed. */
  const BATTERY_QUALITY_KEY = "typstext:battery-quality";
  let batteryQuality = "speed";
  try {
    const stored = localStorage.getItem(BATTERY_QUALITY_KEY);
    if (PREVIEW_QUALITIES.some((q) => q.id === stored)) batteryQuality = stored;
  } catch {
    // storage unavailable: speed
  }
  /** The level in use: Battery saver fixes it at its own level (Speed unless chosen). */
  const effectiveQuality = () => PREVIEW_QUALITIES.find((q) => q.id === (battery ? batteryQuality : previewQuality));
  const previewPixelRatio = () => (window.devicePixelRatio || 1) * effectiveQuality().factor;

  function setPreviewQuality(id) {
    if (id === previewQuality) return;
    previewQuality = id;
    try {
      localStorage.setItem(PREVIEW_QUALITY_KEY, id);
    } catch {
      // lasts until the page is reloaded
    }
    redrawPreview();
    updateQualityButton();
  }

  /** Lets Battery saver choose the pixel ratio this preview controller draws at. */
  function lowerResolution(pv) {
    if (!pv || pv[RESOLUTION_PATCH] || pv.window !== window) return;
    pv[RESOLUTION_PATCH] = true;
    pv.window = new Proxy(window, {
      get(target, key) {
        if (key === "devicePixelRatio") return previewPixelRatio();
        const value = Reflect.get(target, key, target);
        return typeof value === "function" && !/^[A-Z]/.test(String(key)) ? value.bind(target) : value;
      },
    });
  }

  /** Draws the pages on screen again (after a change of resolution). */
  function redrawPreview() {
    const pv = pagedPreview();
    if (!pv) return;
    try {
      for (const page of pv.pages) page.dirty = true;
      pv.render?.();
    } catch {
      // the next scroll or compilation redraws
    }
  }

  function batteryToast(why) {
    const q = PREVIEW_QUALITIES.find((x) => x.id === batteryQuality).label;
    toast(
      battery
        ? `${why}Battery saver: preview at ${q}, compiled when you stop typing and not while the page is hidden; page pre-loading, cursor paragraph, word highlight and rainbow brackets off.`
        : `${why}Battery saver off: your own settings apply again.`,
      "info",
      6000,
    );
  }

  /** Off, on or auto (on while unplugged). */
  function setBatteryMode(mode) {
    if (mode === batteryMode) return;
    batteryMode = mode;
    try {
      localStorage.setItem(BATTERY_KEY, mode);
    } catch {
      // lasts until the page is reloaded
    }
    if (mode === "auto") watchPower();
    const was = battery;
    battery = batteryActive();
    if (battery !== was) {
      applyBatterySaver();
      batteryToast("");
    } else {
      updateQualityButton();
      if (mode === "auto") toast(`Battery saver will turn on by itself when the computer runs on battery${unplugged ? "" : " (it is plugged in now)"}.`, "info", 6000);
    }
  }

  function setBatteryQuality(id) {
    if (id === batteryQuality) return;
    batteryQuality = id;
    try {
      localStorage.setItem(BATTERY_QUALITY_KEY, id);
    } catch {
      // lasts until the page is reloaded
    }
    if (battery) redrawPreview();
    updateQualityButton();
  }

  // Plugged in or not, followed while the mode is auto.
  let powerWatch = null; // Promise of the BatteryManager, or null if unavailable
  function watchPower() {
    if (powerWatch || typeof navigator.getBattery !== "function") return;
    powerWatch = navigator
      .getBattery()
      .then((manager) => {
        const update = () => {
          unplugged = manager.charging === false;
          const was = battery;
          battery = batteryActive();
          if (battery !== was) {
            applyBatterySaver();
            batteryToast(unplugged ? "Running on battery. " : "Plugged in. ");
          }
        };
        manager.addEventListener("chargingchange", update);
        update();
        return manager;
      })
      .catch(() => null);
  }
  const powerKnown = () => typeof navigator.getBattery === "function";

  /** Brings the options that depend on Battery saver in line with it. */
  function applyBatterySaver() {
    applySmoothPreview(smoothPreview, false);
    // The cursor paragraph keeps its saved setting; it only stops while on battery.
    let saved = cursorPara;
    try {
      saved = localStorage.getItem(CURSOR_PARA_KEY) === "1";
    } catch {
      // keeps the current value
    }
    const para = saved && !batterySaver();
    if (para !== cursorPara) setCursorPara(para, { announce: false });
    for (const c of document.querySelectorAll(".cm-editor .cm-content")) {
      try {
        c.cmView?.view?.dispatch({}); // decorations of the extras, again
      } catch {
        // that editor is gone
      }
    }
    installExtrasEverywhere();
    redrawPreview();
    updateQualityButton();
    syncBatteryHolds();
  }
  const QUALITY_BUTTON = `${ATTR}-quality`;

  // The control, on the preview's toolbar right of "Show preview in popup":
  // a text button like the zoom one, with a menu of the three levels.

  function qualityMenuEntries() {
    return [
      { heading: "Preview resolution" },
      ...PREVIEW_QUALITIES.map((q) => ({
        label: q.label,
        hint: battery ? "Battery saver is on: it uses its own level (below)" : q.hint,
        checked: effectiveQuality().id === q.id,
        disabled: battery,
        run: () => setPreviewQuality(q.id),
      })),
      { separator: true },
      { heading: "Battery saver" },
      { label: "Off", checked: batteryMode === "off", run: () => setBatteryMode("off") },
      { label: "On", hint: "Lower resolution, compiles when you stop typing and not while the page is hidden, and the extension's costlier options off", checked: batteryMode === "on", run: () => setBatteryMode("on") },
      {
        label: "When on battery",
        hint: powerKnown() ? "On by itself while the computer is unplugged" : "This browser does not say whether the computer is plugged in",
        disabled: !powerKnown(),
        checked: batteryMode === "auto",
        run: () => setBatteryMode("auto"),
      },
      {
        label: "Battery saver resolution",
        submenu: PREVIEW_QUALITIES.map((q) => ({
          label: q.label,
          hint: q.hint,
          checked: batteryQuality === q.id,
          run: () => setBatteryQuality(q.id),
        })),
      },
      { separator: true },
      { label: "Pause preview", hint: "Stops compiling until you resume", checked: compileWatch.paused, run: () => setPreviewPaused(!compileWatch.paused) },
    ];
  }

  function updateQualityButton() {
    const button = document.querySelector(`[${ATTR}="${QUALITY_BUTTON}"] button`);
    if (!button) return;
    const q = effectiveQuality();
    const text = battery ? `${q.label} (battery)` : q.label;
    if (button.textContent !== text) button.textContent = text;
    button.title = `Preview resolution: ${q.label}${battery ? (batteryMode === "auto" ? ", set by Battery saver (on battery)" : ", set by Battery saver") : ""}. Click to change.`;
  }

  function injectQualityControl() {
    const pane = document.querySelector('[class*="_previewPane_"]');
    const toolbar = pane?.querySelector(':scope > [class*="_toolbar_"]');
    if (!toolbar || toolbar.querySelector(`[${ATTR}="${QUALITY_BUTTON}"]`)) return updateQualityButton();
    const popup = toolbar.querySelector('button[aria-label="Show preview in popup"]');
    const zoom = toolbar.querySelector('button[aria-label="Zoom options"]');
    const group = popup?.parentElement;
    if (!group || group.parentElement !== toolbar || !zoom) return; // not the toolbar we know
    const wrap = group.cloneNode(false);
    wrap.setAttribute(ATTR, QUALITY_BUTTON);
    const button = document.createElement("button");
    button.type = "button";
    button.className = zoom.className; // a text button like the zoom one
    button.setAttribute("aria-haspopup", "menu");
    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const r = button.getBoundingClientRect();
      openContextMenu(r.left, r.bottom + 4, qualityMenuEntries(), { label: "Preview resolution" });
    });
    wrap.appendChild(button);
    group.after(wrap);
    updateQualityButton();
  }

  const COMPILE_HOOK = Symbol("typstext-compile");
  const ORIGINAL_SET_MAIN = Symbol("typstext-set-main"); // the app's setMain, under our hook
  const LONG_COMPILE_MS = 3000;
  const IDLE_MAIN = "__typstext-idle.typ"; // the empty main file, only in the compiler's worker
  const NOTIFY_HOOK = Symbol("typstext-notify");
  const MUTED_RESULTS = new Set(["pages", "outline", "diagnostics"]);
  const compileWatch = {
    core: null,
    paused: false, // Pause preview, or after Cancel: until Resume
    hidden: false, // Battery saver, while the page is not visible
    typing: false, // Battery saver, until the edits stop for TYPING_DELAY_MS
    released: false, // what the compiler was last told: the empty main file
    mute: false, // dropping the results of the empty main file
    busySince: 0,
    box: null,
    cancelling: false,
    outline: [],
  };
  const TYPING_DELAY_MS = 1000;
  /** Whether the compiler should be without its main file now. */
  const holding = () => compileWatch.paused || compileWatch.hidden || compileWatch.typing;

  /**
   * Where the cursor is in the preview while paused. The compiler has no main
   * file then, so its jumpFromCursor() finds nothing; the headings of the last
   * compilation (its outline) keep their places in the preview: the last one
   * before the cursor, in the same file, stands for it. Before the first
   * heading, the top of the first page.
   */
  function pausedJump(path, cursor) {
    const entries = compileWatch.outline.length ? compileWatch.outline : outline.entries;
    let best = null;
    for (const e of entries) {
      const start = e?.source?.range?.start;
      if (!e?.position || e.position.kind !== "paged" || !samePath(e.source.path, path) || !(start <= cursor)) continue;
      if (!best || start >= best.source.range.start) best = e;
    }
    if (best) return [{ ...best.position, x: 0 }];
    return entries.length || samePath(path, previewedPath(editorCtx()) ?? "") ? [{ kind: "paged", index: 0, x: 0, y: 0 }] : [];
  }

  /**
   * Gives the compiler its empty main file (created in its worker: edits still
   * reach it, nothing is compiled). If that fails, no main file at all.
   */
  async function holdMain(core, setMain) {
    try {
      await core.create(IDLE_MAIN, "text/vnd.typst", "");
      const result = await setMain.call(core, IDLE_MAIN, true);
      if (compileWatch.core === core && compileWatch.released) {
        compileWatch.mute = true; // until its results have come (or 2 s)
        setTimeout(() => (compileWatch.mute = false), 2000);
      }
      return result;
    } catch {
      return setMain.call(core, null, true);
    }
  }

  /** The compiler of the open project, hooked so that pausing holds its main file. */
  function watchedCompiler() {
    const ctx = editorCtx();
    const core = ctx?.compiler?.core;
    if (!core || typeof core.setMain !== "function" || typeof core.onStatus !== "function") return null;
    if (compileWatch.core !== core) {
      // Another project (or the first one): not paused, nothing running.
      Object.assign(compileWatch, { core, paused: false, typing: false, released: false, mute: false, busySince: 0, cancelling: false, outline: [] });
    }
    if (!core[COMPILE_HOOK]) {
      core[COMPILE_HOOK] = true;
      const setMain = core.setMain;
      core.setMain = function (path, ...rest) {
        // While held, the app's choice (a restart, another file) waits for the release.
        if (holding() && compileWatch.core === this) {
          compileWatch.released = true;
          return holdMain(this, setMain);
        }
        compileWatch.released = false;
        compileWatch.mute = false;
        return setMain.call(this, path, ...rest);
      };
      core[ORIGINAL_SET_MAIN] = setMain;
      if (typeof core.jumpFromCursor === "function") {
        const jump = core.jumpFromCursor;
        core.jumpFromCursor = function (path, cursor, ...rest) {
          if (compileWatch.released && compileWatch.core === this) return Promise.resolve(pausedJump(path, cursor));
          return jump.call(this, path, cursor, ...rest);
        };
      }
      // Battery saver: an edit holds the main file until the edits stop, so a
      // run of keystrokes is compiled once. Released before the edit is sent,
      // the compiler gets it without compiling (messages keep their order).
      if (typeof core.edit === "function") {
        const edit = core.edit;
        core.edit = function (...args) {
          if (battery && compileWatch.core === this) holdWhileTyping();
          return edit.apply(this, args);
        };
      }
      // Without any main file the compiler rejects completions ("no main file
      // was set"): if the empty one is gone, it is put back and asked again.
      for (const name of ["autocomplete", "definition", "tooltip"]) {
        const ask = core[name];
        if (typeof ask !== "function") continue;
        core[name] = async function (...args) {
          try {
            return await ask.apply(this, args);
          } catch (e) {
            if (!(compileWatch.core === this && compileWatch.released && /no main file/i.test(String(e?.message ?? e)))) throw e;
            await holdMain(this, this[ORIGINAL_SET_MAIN]);
            return ask.apply(this, args);
          }
        };
      }
      // The headings of the last compilation before a pause.
      core.onOutline?.((e) => {
        if (compileWatch.core === core && !compileWatch.released && Array.isArray(e?.entries)) compileWatch.outline = e.entries;
      });
      // "busy" lasts as long as the worker is working, a whole compilation included.
      core.onStatus((s) => {
        if (compileWatch.core !== core) return;
        if (s?.status === "busy") compileWatch.busySince ||= performance.now();
        else if (s?.status === "idle") compileWatch.busySince = 0;
      });
    }
    // The empty main file's results are not the document's: dropped.
    const handler = core.handler;
    if (handler && typeof handler.notify === "function" && !handler[NOTIFY_HOOK]) {
      handler[NOTIFY_HOOK] = true;
      const notify = handler.notify;
      handler.notify = function (name, ...rest) {
        if (compileWatch.core === core && compileWatch.mute && MUTED_RESULTS.has(name)) {
          if (name === "diagnostics") compileWatch.mute = false; // the last one of a compilation
          return undefined;
        }
        return notify.call(this, name, ...rest);
      };
    }
    return { ctx, core };
  }

  /** The file the app previews (its main file), by name, or null. */
  function previewedPath(ctx) {
    try {
      const world = ctx.compiler.world;
      const files = world.files.get();
      const id = world.previewed.get();
      return files.getById?.(id)?.name ?? [...files.byName].find(([, f]) => f.id === id)?.[0] ?? null;
    } catch {
      return null;
    }
  }

  /** Tells the compiler whether it has its main file, if that changed. */
  function syncMain() {
    const w = watchedCompiler();
    const want = holding();
    if (!w || want === compileWatch.released) return;
    const setMain = w.core[ORIGINAL_SET_MAIN];
    if (want) {
      compileWatch.released = true;
      return holdMain(w.core, setMain).catch(() => {});
    }
    const path = previewedPath(w.ctx);
    if (!path) return;
    compileWatch.released = false;
    compileWatch.mute = false;
    return setMain.call(w.core, path).catch?.(() => {});
  }

  let typingTimer = 0;
  function holdWhileTyping() {
    clearTimeout(typingTimer);
    if (!compileWatch.typing) {
      compileWatch.typing = true;
      syncMain();
    }
    typingTimer = setTimeout(() => {
      compileWatch.typing = false;
      syncMain();
    }, TYPING_DELAY_MS);
  }

  /** Battery saver's holds: while the page is hidden, and while typing. */
  function syncBatteryHolds() {
    compileWatch.hidden = battery && document.hidden;
    if (!battery) {
      clearTimeout(typingTimer);
      compileWatch.typing = false;
    }
    syncMain();
  }
  document.addEventListener("visibilitychange", syncBatteryHolds);

  function setPreviewPaused(paused, { announce = true } = {}) {
    const w = watchedCompiler();
    if (!w) return toast("The compiler of this project is not available.", "error");
    if (paused === compileWatch.paused) return;
    compileWatch.paused = paused;
    syncMain();
    if (announce)
      toast(paused ? "Preview paused: edits are kept, nothing is compiled until you resume." : "Preview resumed.", "info");
    updateCompileBox();
  }

  async function cancelCompilation() {
    const w = watchedCompiler();
    if (!w || compileWatch.cancelling) return;
    if (typeof w.ctx.compiler.restartCore !== "function") return toast("This version of typst.app cannot cancel a compilation.", "error");
    compileWatch.cancelling = true;
    compileWatch.paused = true; // the new compiler starts without a main file
    updateCompileBox();
    try {
      await w.ctx.compiler.restartCore();
      toast("Compilation cancelled. The preview is paused until you resume it.", "info", 6000);
    } catch {
      toast("The compiler could not be restarted. Reload the page if it stays busy.", "error", 8000);
    } finally {
      compileWatch.cancelling = false;
      compileWatch.busySince = 0;
      updateCompileBox();
    }
  }

  /** "Compiling… Cancel" after 3 s, or "Preview paused · Resume", over the preview. */
  function updateCompileBox() {
    const host = document.querySelector('[class*="_previewPane_"]');
    const busyFor = compileWatch.busySince ? performance.now() - compileWatch.busySince : 0;
    const state = compileWatch.cancelling
      ? "cancelling"
      : compileWatch.paused
        ? "paused"
        : busyFor > LONG_COMPILE_MS
          ? "busy"
          : null;
    if (!state || !host?.offsetParent) {
      compileWatch.box?.remove();
      compileWatch.box = null;
      return;
    }
    const c = uiColors();
    let box = compileWatch.box;
    if (!box || box.parentElement !== host) {
      box?.remove();
      box = compileWatch.box = h("div", {
        [ATTR]: "compile-box",
        role: "status",
        style: {
          position: "absolute",
          left: "50%",
          bottom: "18px",
          transform: "translateX(-50%)",
          zIndex: "30",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          padding: "8px 10px 8px 14px",
          borderRadius: "8px",
          font: "13px/1.3 system-ui, sans-serif",
          boxShadow: "0 4px 18px rgba(0,0,0,.25)",
          whiteSpace: "nowrap",
        },
      });
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      host.appendChild(box);
    }
    Object.assign(box.style, { background: c.bg, color: c.fg, border: `1px solid ${c.line}` });
    const key = state === "busy" ? `busy${Math.floor(busyFor / 1000)}` : state;
    if (box.dataset.state === key) return;
    box.dataset.state = key;
    const label =
      state === "busy"
        ? `Compiling… ${Math.floor(busyFor / 1000)} s`
        : state === "cancelling"
          ? "Cancelling…"
          : "Preview paused";
    const button =
      state === "busy"
        ? makeButton(c, "Cancel", false, cancelCompilation)
        : state === "paused"
          ? makeButton(c, "Resume", true, () => setPreviewPaused(false))
          : null;
    if (button) Object.assign(button.style, { padding: "4px 12px" });
    box.title =
      state === "busy"
        ? "Cancel restarts Typst's compiler and pauses the preview, so it does not start again on the same text"
        : state === "paused"
          ? "Edits are kept; the preview compiles again when you resume"
          : "";
    box.replaceChildren(h("span", {}, label), ...(button ? [button] : []));
  }

  // --- Improve panel: Ignore warnings in packages ----------------------------
  // The panel and the badge on its sidebar button both come from
  // ui.diagnostics.live, which the app fills from the compiler with
  // ui.updateSlice(). A warning from a package carries `package` (the app's
  // own isPackageWarning()). Ignored, they are taken out of that list as it is
  // stored: they leave the badge and the panel's counts, and Typst's "Show
  // warnings in packages" disappears with nothing left to show. Our check,
  // under it (or in its place), brings them back.
  const IGNORE_PKG_WARNINGS_KEY = "typstext:ignore-package-warnings";
  let ignorePkgWarnings = false;
  try {
    ignorePkgWarnings = localStorage.getItem(IGNORE_PKG_WARNINGS_KEY) === "1";
  } catch {
    // storage unavailable: off
  }
  const pkgWarnings = { ui: null, raw: null, count: 0 };
  const isPackageWarning = (d) => d?.package != null && d.severity === "warning";
  const DIAG_HOOK = Symbol("typstext-diagnostics");

  function hookDiagnostics() {
    const ui = editorCtx()?.ui;
    if (!ui || typeof ui.updateSlice !== "function" || typeof ui.get !== "function") return;
    if (pkgWarnings.ui !== ui) Object.assign(pkgWarnings, { ui, raw: null, count: 0 });
    if (ui[DIAG_HOOK]) return;
    ui[DIAG_HOOK] = true;
    const update = ui.updateSlice;
    ui.updateSlice = function (fn, ...rest) {
      if (typeof fn !== "function") return update.call(this, fn, ...rest);
      return update.call(
        this,
        (state) => {
          const next = fn(state);
          const live = next?.diagnostics?.live;
          // Only a new list from the compiler; the rest pass ours through.
          if (next === state || !Array.isArray(live) || live === state?.diagnostics?.live) return next;
          pkgWarnings.raw = live;
          pkgWarnings.count = live.filter(isPackageWarning).length;
          if (!ignorePkgWarnings || !pkgWarnings.count) return next;
          return { ...next, diagnostics: { ...next.diagnostics, live: live.filter((d) => !isPackageWarning(d)) } };
        },
        ...rest,
      );
    };
    // The list already stored, through the hook.
    try {
      const live = ui.get().diagnostics?.live;
      if (Array.isArray(live)) ui.updateSlice((s) => ({ diagnostics: { ...s.diagnostics, live: live.slice() } }));
    } catch {
      // the next compilation fills it
    }
  }

  function setIgnorePkgWarnings(value) {
    ignorePkgWarnings = value;
    try {
      localStorage.setItem(IGNORE_PKG_WARNINGS_KEY, value ? "1" : "0");
    } catch {
      // lasts until the page is reloaded
    }
    const { ui, raw } = pkgWarnings;
    if (ui && raw) {
      try {
        ui.updateSlice((s) => ({ diagnostics: { ...s.diagnostics, live: raw.slice() } }));
      } catch {
        // the next compilation applies it
      }
    }
    injectIgnorePkgWarnings();
  }

  /** Class names of Typst's checkbox row, from its stylesheet (its own row may be gone). */
  let checkboxClasses = null;
  function typstCheckboxClasses() {
    if (checkboxClasses) return checkboxClasses;
    const shown = document.querySelector('[class*="_showPackageWarnings_"]');
    if (shown) return (checkboxClasses = shown.className);
    // Its two classes: Checkbox's own (_checkbox_…) and the panel's spacing.
    const found = {};
    for (const sheet of document.styleSheets) {
      let rules = null;
      try {
        rules = sheet.cssRules;
      } catch {
        continue; // a stylesheet of another origin
      }
      for (const r of rules ?? []) {
        const m = /^\.(_(checkbox|showPackageWarnings)_[a-z0-9]+_\d+)$/.exec(r.selectorText ?? "");
        if (m) found[m[2]] ??= m[1];
      }
    }
    const classes = [found.checkbox, found.showPackageWarnings].filter(Boolean);
    return classes.length === 2 ? (checkboxClasses = classes.join(" ")) : null;
  }

  const IGNORE_ROW = `${ATTR}-ignore-pkg-warnings`;
  function injectIgnorePkgWarnings() {
    const panel = document.querySelector('[class*="_improvePanel_"]');
    const content = panel?.querySelector(':scope > [class*="_content_"]');
    let row = document.getElementById(IGNORE_ROW);
    if (!content || !pkgWarnings.count) return row?.remove();
    const theirs = content.querySelector('[class*="_showPackageWarnings_"]')?.parentElement;
    if (!row) {
      row = h("div", { id: IGNORE_ROW, [ATTR]: "ignore-package-warnings" });
      const box = h("div", {});
      const input = h("input", { type: "checkbox", id: `${IGNORE_ROW}-input` });
      input.addEventListener("change", () => setIgnorePkgWarnings(input.checked));
      const label = h("label", { htmlFor: `${IGNORE_ROW}-input` });
      box.append(input, h("p", {}, label));
      row.append(box);
    }
    const box = row.firstElementChild;
    const classes = typstCheckboxClasses();
    if (classes) box.className = classes;
    else Object.assign(box.style, { display: "flex", alignItems: "center", gap: "6px", padding: "4px 12px", fontSize: "12px" });
    box.title = "Ignored, they leave the panel and the badge on its button. Typst Web Extras.";
    const input = box.querySelector("input");
    input.checked = ignorePkgWarnings;
    const text = `Ignore warnings in packages (${pkgWarnings.count})`;
    const label = box.querySelector("label");
    if (label.textContent !== text) label.textContent = text;
    // Under Typst's check; without it, under the Typst group, else first.
    // The group headers are buttons (_groupHeader_) with an icon and a title
    // (_title_); Typst's (the compiler's) is the first one.
    const groupRows = [...content.children].filter((c) => c !== row && c.querySelector('[class*="_groupHeader_"]'));
    const typstGroup =
      groupRows.find((c) => c.querySelector('[class*="_groupHeader_"] [class*="_title_"]')?.textContent.trim() === "Typst") ?? groupRows[0];
    const after = theirs ?? typstGroup;
    if (after) {
      if (after.nextElementSibling !== row) after.after(row);
    } else if (content.firstElementChild !== row) content.prepend(row);
  }

  // Last: applyBatterySaver() uses the compile watch above.
  if (battery) applyBatterySaver();
  if (batteryMode === "auto") watchPower();

  setInterval(() => {
    if (currentProjectId() === null) return;
    watchedCompiler();
    updateCompileBox();
    injectQualityControl();
    hookDiagnostics();
    injectIgnorePkgWarnings();
  }, 500);

  function setExtra(id, value) {
    extras = { ...extras, [id]: value };
    try {
      localStorage.setItem(EXTRAS_KEY, JSON.stringify(extras));
    } catch {
      // lasts until the page is reloaded
    }
    installExtrasEverywhere();
    // Redraw: the decorations function runs again on any update.
    for (const c of document.querySelectorAll(".cm-editor .cm-content")) {
      const view = c.cmView?.view;
      if (view && extrasViews.has(view)) {
        try {
          view.dispatch({});
        } catch {
          // next update redraws
        }
      }
    }
    if (id === "typewriter" && value) centerCursor(getEditorView());
  }

  // Typewriter scrolling: after typing, deleting, undo/redo or moving the
  // cursor with the keyboard (not with the mouse: the line clicked stays put).
  function centerCursor(view) {
    const cm = view && cmClasses(view);
    if (!cm) return;
    requestAnimationFrame(() => {
      try {
        view.dispatch({ effects: cm.EditorView.scrollIntoView(view.state.selection.main.head, { y: "center" }) });
      } catch {
        // the view went away
      }
    });
  }

  function typewriterUpdate(update, cm) {
    if (!extras.typewriter || !update.view.hasFocus || !(update.docChanged || update.selectionSet)) return;
    const moved = update.transactions.some(
      (tr) =>
        typeof tr.isUserEvent === "function" &&
        (tr.isUserEvent("input") ||
          tr.isUserEvent("delete") ||
          tr.isUserEvent("undo") ||
          tr.isUserEvent("redo") ||
          tr.isUserEvent("move") ||
          (tr.isUserEvent("select") && !tr.isUserEvent("select.pointer"))),
    );
    if (moved) centerCursor(update.view);
  }

  /** Visible lines of the view: [{from, to, number, text}]. */
  function visibleLines(view) {
    const out = [];
    const doc = view.state.doc;
    for (const { from, to } of view.visibleRanges) {
      for (let pos = from; pos <= to; ) {
        const line = doc.lineAt(pos);
        if (!out.length || out[out.length - 1].number < line.number) out.push(line);
        pos = line.to + 1;
      }
    }
    return out;
  }

  // Indentation unit of a document: the smallest indentation in its first lines.
  const indentUnits = new WeakMap(); // doc → columns
  function indentUnit(doc, tabSize) {
    let unit = indentUnits.get(doc);
    if (unit) return unit;
    unit = Infinity;
    for (let n = 1; n <= Math.min(doc.lines, 2000); n++) {
      const cols = leadingColumns(doc.line(n).text, tabSize);
      if (cols.cols > 0 && !cols.blank) unit = Math.min(unit, cols.cols);
    }
    unit = Number.isFinite(unit) ? Math.max(2, Math.min(8, unit)) : 2;
    indentUnits.set(doc, unit);
    return unit;
  }

  function leadingColumns(text, tabSize) {
    let cols = 0;
    let i = 0;
    for (; i < text.length; i++) {
      if (text[i] === " ") cols++;
      else if (text[i] === "\t") cols += tabSize - (cols % tabSize);
      else break;
    }
    return { cols, chars: i, blank: i === text.length };
  }

  // Brackets of a document with their nesting depth (−1: unmatched closer).
  // Skips comments (// and nested /* */), strings closed on the same line,
  // raw text (`…`, ```…```) and escaped characters. A heuristic, not Typst's
  // parser: in markup a lone " is text, and // after ":" is part of a URL.
  const bracketCache = new WeakMap(); // doc → {pos: Int32Array, depth: Int8Array}
  const OPEN = { "(": ")", "[": "]", "{": "}" };
  const CLOSE = { ")": "(", "]": "[", "}": "{" };

  function bracketsOf(doc) {
    let found = bracketCache.get(doc);
    if (found) return found;
    const text = doc.toString();
    const pos = [];
    const depth = [];
    const stack = []; // {ch, index in pos}
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === "/" && text[i + 1] === "/" && text[i - 1] !== ":") {
        const nl = text.indexOf("\n", i);
        i = nl < 0 ? text.length : nl;
        continue;
      }
      if (ch === "/" && text[i + 1] === "*") {
        let level = 1;
        i += 2;
        for (; i < text.length && level > 0; i++) {
          if (text[i] === "/" && text[i + 1] === "*") level++, i++;
          else if (text[i] === "*" && text[i + 1] === "/") level--, i++;
        }
        i--;
        continue;
      }
      if (ch === '"') {
        let j = i + 1;
        while (j < text.length && text[j] !== '"' && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
        if (text[j] === '"') i = j;
        continue;
      }
      if (ch === "`") {
        let n = 1;
        while (text[i + n] === "`") n++;
        if (n === 2) {
          i++; // `` is an empty raw
          continue;
        }
        const end = text.indexOf("`".repeat(n), i + n);
        i = end >= 0 ? end + n - 1 : i + n - 1;
        continue;
      }
      if (OPEN[ch]) {
        stack.push({ ch, at: pos.length });
        pos.push(i);
        depth.push(stack.length - 1);
      } else if (CLOSE[ch]) {
        if (stack.length && stack[stack.length - 1].ch === CLOSE[ch]) {
          const open = stack.pop();
          pos.push(i);
          depth.push(depth[open.at]);
        } else {
          pos.push(i);
          depth.push(-1);
        }
      }
    }
    found = { pos: Int32Array.from(pos), depth: Int16Array.from(depth) };
    bracketCache.set(doc, found);
    return found;
  }

  function firstAtOrAfter(arr, value) {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /** Decorations of the extras that are on, recomputed only when what they depend on changes. */
  function extrasDecorations(view, cm, cache) {
    if (!anyExtra()) return cm.Decoration.none;
    const { state } = view;
    const sel = state.selection.main;
    const flags = EDITOR_EXTRAS.map((x) => (extraOn(x.id) ? 1 : 0)).join("");
    const key = [flags, state.doc, sel.anchor, sel.head, view.viewport.from, view.viewport.to, view.defaultCharacterWidth, view.hasFocus];
    if (cache.key && key.every((k, i) => k === cache.key[i])) return cache.set;
    cache.key = key;
    try {
      cache.set = buildExtras(view, cm);
    } catch {
      cache.set = cm.Decoration.none;
    }
    return cache.set;
  }

  function buildExtras(view, cm) {
    const extras = activeExtras(); // as they apply now (Battery saver)
    const { Decoration } = cm;
    const { state } = view;
    const doc = state.doc;
    const sel = state.selection.main;
    const lines = visibleLines(view);
    const ranges = [];
    const mark = (cls) => Decoration.mark({ class: cls });

    if (extras.focus) {
      const para = paragraphAt(doc, sel.head);
      const lo = para ? doc.lineAt(para.from).number : doc.lineAt(sel.head).number;
      const hi = para ? doc.lineAt(para.to).number : lo;
      const dim = Decoration.line({ class: `${ATTR}-dim` });
      for (const line of lines) if (line.number < lo || line.number > hi) ranges.push(dim.range(line.from));
    }

    if (extras.indent) {
      const tab = state.tabSize || 2;
      const unit = indentUnit(doc, tab);
      const charW = view.defaultCharacterWidth || 8;
      // The line's own padding, without Typst's hanging indent (padding + negative text-indent).
      const plain = view.contentDOM.querySelector(".cm-line:not([style])");
      const base = plain ? parseFloat(getComputedStyle(plain).paddingLeft) || 8 : 8;
      const levelOf = (n) => {
        const t = doc.line(n).text;
        const c = leadingColumns(t, tab);
        return c.blank ? null : Math.floor(c.cols / unit);
      };
      for (const line of lines) {
        let level = levelOf(line.number);
        if (level === null) {
          // Blank line: continue the guides of the lines around it.
          let up = null;
          let down = null;
          for (let n = line.number - 1; n >= 1 && line.number - n <= 200 && up === null; n--) up = levelOf(n);
          for (let n = line.number + 1; n <= doc.lines && n - line.number <= 200 && down === null; n++) down = levelOf(n);
          level = Math.min(up ?? 0, down ?? 0);
        }
        if (level < 1) continue;
        ranges.push(
          Decoration.line({
            class: `${ATTR}-indent`,
            attributes: {
              style: `--${ATTR}-unit: ${unit * charW}px; --${ATTR}-guides: ${level * unit * charW}px; --${ATTR}-base: ${base}px`,
            },
          }).range(line.from),
        );
      }
    }

    if (extras.trailing) {
      const trailing = mark(`${ATTR}-trailing`);
      const typingAt = sel.empty ? sel.head : -1;
      for (const line of lines) {
        const m = /[ \t]+$/.exec(line.text);
        if (!m || typingAt === line.to) continue; // none, or being typed (cursor at the end)
        ranges.push(trailing.range(line.from + m.index, line.to));
      }
    }

    if (extras.word && sel.empty && view.hasFocus) {
      const word = state.wordAt(sel.head);
      const text = word && state.sliceDoc(word.from, word.to);
      if (text && text.length >= 2 && text.length <= 80 && /\S/.test(text)) {
        const isWord = state.charCategorizer(sel.head);
        const wordMark = mark(`${ATTR}-word`);
        const re = new RegExp(escapeRegExp(text), "g");
        const found = [];
        for (const line of lines) {
          for (const m of line.text.matchAll(re)) {
            const from = line.from + m.index;
            const to = from + text.length;
            const before = from > line.from ? state.sliceDoc(from - 1, from) : "";
            const after = to < line.to ? state.sliceDoc(to, to + 1) : "";
            if ((before && isWord(before) === 0) || (after && isWord(after) === 0)) continue; // part of a longer word
            found.push(wordMark.range(from, to));
          }
        }
        if (found.length > 1) ranges.push(...found);
      }
    }

    if (extras.brackets && lines.length) {
      const { pos, depth } = bracketsOf(doc);
      const marks = [0, 1, 2].map((i) => mark(`${ATTR}-b${i}`));
      const start = lines[0].from;
      const end = lines[lines.length - 1].to;
      for (let i = firstAtOrAfter(pos, start); i < pos.length && pos[i] < end; i++) {
        if (depth[i] >= 0) ranges.push(marks[depth[i] % 3].range(pos[i], pos[i] + 1));
      }
    }

    return Decoration.set(ranges, true);
  }

  // The submenu: a menu of our own next to Typst's, with the same classes.
  // Typst closes its menus on a mousedown outside them, so ours stops those
  // events: the menu stays open while the checks are toggled.
  let extrasSubmenu = null;

  function closeExtrasSubmenu() {
    extrasSubmenu?.menu.remove();
    extrasSubmenu?.parentLi.setAttribute("data-selected", "false");
    extrasSubmenu?.parentLi.setAttribute("aria-expanded", "false");
    extrasSubmenu = null;
  }

  function buildExtrasItems(ul, mainUl, itemClass, innerClass) {
    const ref = mainUl.querySelector('li[aria-checked="true"]');
    const checkedClass = [...(ref?.classList ?? [])].find((c) => /^_checked_/.test(c));
    const tick = ref?.querySelector(":scope > svg");
    ul.replaceChildren(
      ...EDITOR_EXTRAS.map((x) => {
        const off = batterySaver() && BATTERY_OFF_EXTRAS.has(x.id);
        const on = extraOn(x.id);
        const li = h("li", {
          className: itemClass,
          role: "menuitemcheckbox",
          "aria-checked": String(on),
          "aria-disabled": String(off),
          tabIndex: -1,
          "data-selected": "false",
          title: off ? BATTERY_HINT : x.hint,
          [ATTR]: `extra-${x.id}`,
        });
        if (off) li.style.opacity = "0.5";
        if (on && checkedClass) li.classList.add(checkedClass);
        if (on && tick) li.append(tick.cloneNode(true));
        li.append(h("span", { className: innerClass }, x.label));
        li.addEventListener("mouseenter", () => li.setAttribute("data-selected", String(!off)));
        li.addEventListener("mouseleave", () => li.setAttribute("data-selected", "false"));
        li.addEventListener("click", () => {
          if (off) return;
          setExtra(x.id, !extras[x.id]);
          buildExtrasItems(ul, mainUl, itemClass, innerClass);
        });
        return li;
      }),
    );
  }

  function openExtrasSubmenu(parentLi, mainMenu) {
    if (extrasSubmenu?.parentLi === parentLi && extrasSubmenu.menu.isConnected) return;
    closeExtrasSubmenu();
    const mainUl = mainMenu.querySelector("ul");
    const template = [...mainUl.querySelectorAll(':scope > li[role="menuitem"]')].find((li) => !li.hasAttribute(ATTR));
    const itemClass = [...(template?.classList ?? [])].filter((c) => !/^_checked_/.test(c)).join(" ");
    const innerClass = template?.querySelector(":scope > span")?.className ?? "";
    const ul = h("ul", { role: "menu", tabIndex: -1 });
    const menu = h("div", { className: mainMenu.className, [ATTR]: "extras-submenu", style: { height: "auto", minWidth: "auto" } }, ul);
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) menu.addEventListener(type, (e) => e.stopPropagation());
    buildExtrasItems(ul, mainUl, itemClass, innerClass);
    mainMenu.parentElement.appendChild(menu);
    // Beside the entry, inside the window (on the left if there is no room).
    const m = mainMenu.getBoundingClientRect();
    const li = parentLi.getBoundingClientRect();
    const r = menu.getBoundingClientRect();
    const padTop = parseFloat(getComputedStyle(mainMenu).paddingTop) + parseFloat(getComputedStyle(mainUl).paddingTop) || 0;
    const left = m.right + r.width <= window.innerWidth - MENU_MARGIN ? m.right : Math.max(MENU_MARGIN, m.left - r.width);
    const top = Math.max(MENU_MARGIN, Math.min(li.top - padTop, window.innerHeight - MENU_MARGIN - r.height));
    // The menus are placed in viewport coordinates; correct for an offset container.
    const origin = menu.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
    menu.style.left = `${left - origin.left}px`;
    menu.style.top = `${top - origin.top}px`;
    parentLi.setAttribute("data-selected", "true");
    parentLi.setAttribute("aria-expanded", "true");
    extrasSubmenu = { menu, parentLi };
  }

  /** The "Editor extras ›" entry, a copy of Typst's own submenu entries (Cursor size). */
  function buildExtrasEntry(submenuTemplate, mainMenu) {
    const li = document.createElement("li");
    li.className = [...submenuTemplate.classList].filter((c) => !/^_checked_/.test(c)).join(" ");
    li.setAttribute(ATTR, "editor-extras");
    li.setAttribute("role", "menuitem");
    li.setAttribute("aria-haspopup", "true");
    li.setAttribute("aria-expanded", "false");
    li.setAttribute("tabindex", "-1");
    li.setAttribute("data-selected", "false");
    li.title = "Optional additions to the editor";
    const span = document.createElement("span");
    span.className = submenuTemplate.querySelector(":scope > span")?.className ?? "";
    span.textContent = "Editor extras";
    span.appendChild(extensionMark());
    li.appendChild(span);
    const arrow = submenuTemplate.querySelector(":scope > svg");
    if (arrow) li.appendChild(arrow.cloneNode(true));
    if (submenuTemplate.dataset.menu !== undefined) {
      li.dataset.menu = submenuTemplate.dataset.menu;
      li.dataset.item = "-1"; // Typst's "none": its own entries and submenus let go
      for (const child of li.children) child.style.pointerEvents = "none";
    }
    li.addEventListener("mouseenter", () => openExtrasSubmenu(li, mainMenu));
    li.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openExtrasSubmenu(li, mainMenu);
    });
    // Another entry of the menu closes it.
    mainMenu.querySelector("ul").addEventListener("mouseover", (e) => {
      const other = e.target.closest?.("li");
      if (other && other !== li && extrasSubmenu?.parentLi === li) closeExtrasSubmenu();
    });
    return li;
  }

  const VIEW_MENU_ACTIONS = [
    {
      id: "compact-layout",
      label: "Compact layout",
      layout: true,
      checked: () => compact,
      run: () => applyCompact(!compact),
    },
    {
      id: "zen-mode",
      label: "Zen mode",
      keybind: "Shift-Alt-Z",
      layout: true,
      projectOnly: true,
      hint: "Only the editor and the preview, in full screen. Esc exits.",
      run: () => setZen(true),
    },
    {
      id: "smart-jump",
      label: "Preview click skips template code",
      after: "Show both panels",
      hint: "A click on something a template or package made (a cover, a label…) goes to your nearest text instead of their code. Shift+click keeps Typst's jump.",
      checked: () => smartJump,
      run: () => setSmartJump(!smartJump),
    },
    {
      id: "floating-outline",
      label: "Floating outline",
      after: "Settings panel",
      hint: "The document's headings over the document, folded into dashes until you hover them",
      checked: () => floatingOutline,
      run: () => setFloatingOutline(!floatingOutline),
    },
    {
      id: "cursor-paragraph",
      label: "Show cursor paragraph in preview",
      after: "Show both panels",
      checked: () => cursorPara,
      enabled: () => !batterySaver(),
      disabledHint: () => BATTERY_HINT,
      run: () => setCursorPara(!cursorPara),
    },
    {
      id: "folder-extras",
      label: "Folder names and colors",
      dashboardOnly: true,
      hint: "Folder names centered and shrunk to fit their card; right-click a folder to give it a color",
      checked: () => folderExtras,
      run: () => setFolderExtras(!folderExtras),
    },
    {
      id: "editor-context-menu",
      label: "Editor context menu",
      hint: "Right-click in the editor: actions for math, text or a package import. Shift+right-click shows the browser's menu.",
      checked: () => editorMenu,
      run: () => setEditorMenu(!editorMenu),
    },
    {
      id: "dblclick-preview",
      label: "Double-click shows it in preview",
      checked: () => dblclickPreview,
      run: () => setDblclickPreview(!dblclickPreview),
    },
    {
      id: "smooth-preview",
      label: "Smooth page loading in preview",
      after: "Show both panels",
      checked: () => smoothOn(),
      enabled: () => !battery,
      disabledHint: () => BATTERY_HINT,
      run: () => applySmoothPreview(!smoothPreview),
    },
    {
      id: "pause-preview",
      label: "Pause preview",
      projectOnly: true,
      after: "Show both panels",
      hint: "Stops compiling while you edit; the preview keeps its last pages until you resume",
      checked: () => compileWatch.paused,
      run: () => setPreviewPaused(!compileWatch.paused),
    },
    {
      id: "battery-saver",
      label: "Battery saver",
      projectOnly: true,
      after: "Show both panels",
      hint: "Lower preview resolution; compiles when you stop typing and not while the page is hidden; page pre-loading, cursor paragraph, word highlight and rainbow brackets off. To turn it on by itself on battery: the resolution button on the preview's toolbar",
      checked: () => battery, // also when "When on battery" turned it on
      run: () => setBatteryMode(battery ? "off" : "on"),
    },
  ];

  function injectViewMenu() {
    const button = menuBarButton("View");
    if (button?.getAttribute("aria-expanded") !== "true") return;
    const ul = openMenuList();
    if (!ul || ul.querySelector(`[${ATTR}]`)) return;
    const items = [...ul.querySelectorAll('li[role="menuitem"]')];
    // Without a project open (dashboard) only the layout applies: the rest act
    // on the editor and the preview.
    const inProject = currentProjectId() !== null;
    // In a project: with Typst's own display toggles (Show toolbar, Wrap lines…).
    // On the dashboard the checked entries are Grid view / List view, a choice
    // of their own: below them, after a separator.
    const anchor = inProject
      ? (items.find((li) => li.textContent.trim() === "Wrap lines") ?? items.find((li) => li.hasAttribute("aria-checked")))
      : items.findLast((li) => li.hasAttribute("aria-checked"));
    if (!anchor) return;
    let after = anchor;
    if (!inProject) {
      const hr = document.createElement("hr");
      hr.setAttribute(ATTR, "separator");
      after.after(hr);
      after = hr;
    }
    // In a project, Compact layout and Zen mode go with the layout entries,
    // under "Split views horizontally" (else with the rest).
    // Entries with `after` go under that Typst entry (in their order); the
    // rest, or all if that entry is missing, after Wrap lines.
    let layoutAfter = inProject ? items.find((li) => li.textContent.trim() === "Split views horizontally") : null;
    const lastUnder = new Map(); // Typst entry → our last entry under it
    for (const action of VIEW_MENU_ACTIONS) {
      // dashboardOnly: about the project list, so only without a project open.
      const shown = inProject ? !action.dashboardOnly : (action.layout || action.dashboardOnly) && !action.projectOnly;
      if (!shown) continue;
      const li = buildItem(action, anchor, ul, button); // anchor: template with a check
      if (action.layout && layoutAfter) {
        layoutAfter.after(li);
        layoutAfter = li;
        continue;
      }
      const target = inProject && action.after ? items.find((x) => x.textContent.trim() === action.after) : null;
      if (target) {
        (lastUnder.get(target) ?? target).after(li);
        lastUnder.set(target, li);
        continue;
      }
      after.after(li);
      after = li;
    }
    // Editor extras ›, under Typst's "Cursor size ›" (else after our entries).
    if (inProject) {
      const cursorSize = items.find((li) => li.textContent.trim() === "Cursor size");
      const template = cursorSize ?? items.find((li) => li.getAttribute("aria-haspopup") === "true");
      const menu = ul.closest('[class*="_contextMenu_"]');
      if (template && menu) (cursorSize ?? after).after(buildExtrasEntry(template, menu));
    }
  }

  function injectEditMenu() {
    const button = menuBarButton("Edit");
    if (button?.getAttribute("aria-expanded") !== "true") return;
    const ul = openMenuList();
    if (!ul || ul.querySelector(`[${ATTR}]`)) return;
    const template = ul.querySelector('li[role="menuitem"]');
    if (!template) return;

    const hr = document.createElement("hr");
    hr.setAttribute(ATTR, "separator");
    ul.appendChild(hr);
    for (const action of EDIT_MENU_ACTIONS) ul.appendChild(buildItem(action, template, ul, button));
  }

  // ---------------------------------------------------------------------------
  // Upload a folder or a ZIP to the project root
  // ---------------------------------------------------------------------------
  // Typst's own "Pick a folder" keeps the folder name, so everything lands in a
  // subfolder. These buttons hand the files to Typst's upload dialog with paths
  // relative to the project root instead: Typst then creates the subfolders,
  // overwrites the files that already exist and applies its own limits.

  const JUNK_RE = /(^|\/)(__MACOSX|\.git|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;

  const MIME_BY_EXT = {
    typ: "text/plain", toml: "text/plain", txt: "text/plain", md: "text/markdown", bib: "text/plain",
    yml: "text/yaml", yaml: "text/yaml", csv: "text/csv", json: "application/json", xml: "text/xml",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
    svg: "image/svg+xml", pdf: "application/pdf", ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
  };
  const mimeOf = (name) => MIME_BY_EXT[name.split(".").pop().toLowerCase()] ?? "";

  /** Paths relative to the root: drops junk and, if `unwrap`, a single wrapping folder. */
  function toRootPaths(entries, unwrap = true) {
    let list = entries.filter((e) => e.path && !JUNK_RE.test(e.path));
    const tops = new Set(list.map((e) => e.path.split("/")[0]));
    if (unwrap && list.length && tops.size === 1 && list.every((e) => e.path.includes("/"))) {
      const strip = [...tops][0].length + 1;
      list = list.map((e) => ({ ...e, path: e.path.slice(strip) }));
    }
    return list;
  }

  /**
   * Reads the files of a ZIP archive (stored or deflated, no ZIP64, no encryption).
   * `unwrap: false` keeps the paths as they are (for Typst's own project backups).
   */
  async function readZip(file, { unwrap = true } = {}) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const dv = new DataView(buf.buffer);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("not a valid ZIP file");
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    if (count === 0xffff || p === 0xffffffff) throw new Error("ZIP files larger than 4 GB (ZIP64) are not supported");

    const utf8 = new TextDecoder();
    const entries = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("the ZIP index is damaged");
      const flags = dv.getUint16(p + 8, true);
      const method = dv.getUint16(p + 10, true);
      const mtime = dv.getUint16(p + 12, true);
      const mdate = dv.getUint16(p + 14, true);
      const compSize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const path = utf8.decode(buf.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, "/");
      p += 46 + nameLen + extraLen + commentLen;
      if (path.endsWith("/")) continue; // directory entry
      if (flags & 1) throw new Error(`"${path}" is encrypted; password-protected ZIP files are not supported`);
      if (method !== 0 && method !== 8) throw new Error(`"${path}" uses an unsupported compression method (${method})`);
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const raw = buf.subarray(start, start + compSize);
      const lastModified = new Date(
        1980 + (mdate >> 9), ((mdate >> 5) & 15) - 1, mdate & 31,
        mtime >> 11, (mtime >> 5) & 63, (mtime & 31) * 2,
      ).getTime();
      entries.push({ path, method, raw, lastModified });
    }

    return Promise.all(
      toRootPaths(entries, unwrap).map(async (e) => {
        const data =
          e.method === 0
            ? e.raw
            : await new Response(new Blob([e.raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
        return new File([data], e.path, { type: mimeOf(e.path), lastModified: e.lastModified });
      }),
    );
  }

  /** Files chosen with a folder picker, renamed relative to the chosen folder. */
  function folderFilesToRoot(fileList) {
    const entries = [...fileList].map((file) => ({
      file,
      path: file.webkitRelativePath.replace(/\\/g, "/").split("/").slice(1).join("/"),
    }));
    // A fresh File has an empty webkitRelativePath, so Typst keeps our name.
    return entries
      .filter((e) => e.path && !JUNK_RE.test(e.path))
      .map((e) => new File([e.file], e.path, { type: e.file.type || mimeOf(e.path), lastModified: e.file.lastModified }));
  }

  function pickFiles({ directory = false, accept = "" } = {}) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept;
      if (directory) input.webkitdirectory = true;
      input.addEventListener("change", () => resolve(input.files), { once: true });
      input.addEventListener("cancel", () => resolve(null), { once: true });
      input.click();
    });
  }

  function waitFor(selector, timeoutMs = 4000) {
    return new Promise((resolve) => {
      const found = document.querySelector(selector);
      if (found) return resolve(found);
      const obs = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) {
          obs.disconnect();
          resolve(el);
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        obs.disconnect();
        resolve(null);
      }, timeoutMs);
    });
  }

  /** Opens Typst's upload dialog with `files` already listed, ready to confirm. */
  async function openUploadDialogWith(files, note) {
    if (!files.length) return toast("There are no files to upload.", "info");
    const UPLOAD = 'button[aria-label="Upload a new file"]';
    let uploadBtn = document.querySelector(UPLOAD);
    if (!uploadBtn) {
      // The button lives in the Files panel: open it if it is closed.
      document.querySelector('button[aria-label="Explore files"]')?.click();
      uploadBtn = await waitFor(UPLOAD, 2000);
    }
    if (!uploadBtn) return toast("Typst's upload button was not found.", "error");
    uploadBtn.click();
    const input = await waitFor("#input-upload-dir");
    if (!input) return toast("Could not open Typst's upload dialog.", "error");
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    toast(
      `${files.length} file${files.length === 1 ? "" : "s"} ready to upload to the project root.` + (note ? `\n${note}` : ""),
      "info",
      8000,
    );
  }

  // --- Safety copy before overwriting ------------------------------------------
  // Uploading to the root replaces files. Before Typst's dialog opens, the
  // current project is read in full (Typst's own "Backup project" ZIP, kept in
  // memory instead of downloaded), so any safety copy exists before anything
  // is overwritten. The copies are added to the same upload, or downloaded.

  const SAFETY_KEY = "typstext:upload-safety";
  const SAFETY_MODES = [
    {
      id: "rename",
      label: "Keep each overwritten file as old_<name>",
      hint: "The current version of every replaced file is kept next to it, with the old_ prefix.",
    },
    {
      id: "download",
      label: "Download a backup of the project",
      hint: "A ZIP of the current project is saved to your downloads before the upload.",
    },
    {
      id: "folder",
      label: "Copy the current project to an old_ subfolder",
      hint: "All current files are copied to old_<date>/ inside the project.",
    },
    { id: "none", label: "Do nothing", hint: "Existing files are overwritten without any copy." },
  ];
  const DEFAULT_SAFETY = "folder";

  function loadSafetyMode() {
    try {
      const v = localStorage.getItem(SAFETY_KEY);
      return SAFETY_MODES.some((m) => m.id === v) ? v : DEFAULT_SAFETY;
    } catch {
      return DEFAULT_SAFETY;
    }
  }

  function saveSafetyMode(id) {
    try {
      localStorage.setItem(SAFETY_KEY, id);
    } catch {
      // storage unavailable: the choice applies to this upload only
    }
  }

  /** Local date and time as 2026-12-10_1532, for file and folder names. */
  function timestamp() {
    const d = new Date();
    const p = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  }

  /** Resolves with the open menu's item whose label starts with `label`, or null. */
  async function waitForMenuItem(label, timeoutMs = 3000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const item = [...(openMenuList()?.querySelectorAll('li[role="menuitem"]') ?? [])].find((li) =>
        li.textContent.trim().startsWith(label),
      );
      if (item) return item;
      await new Promise((r) => setTimeout(r, 50));
    }
    return null;
  }

  /**
   * Runs Typst's File → Backup project and returns its ZIP ({name, blob}) without
   * downloading it: while it runs, the Blob behind the download link is captured
   * and the link's click is swallowed.
   */
  async function captureProjectBackup(timeoutMs = 60000) {
    const fileBtn = menuBarButton("File");
    if (!fileBtn) throw new Error("Typst's File menu was not found");
    const blobs = new Map();
    const createObjectURL = URL.createObjectURL;
    const anchorClick = HTMLAnchorElement.prototype.click;
    let resolveZip;
    const zip = new Promise((r) => (resolveZip = r));
    URL.createObjectURL = function (obj) {
      const url = createObjectURL.call(URL, obj);
      if (obj instanceof Blob) blobs.set(url, obj);
      return url;
    };
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && /\.zip$/i.test(this.download) && blobs.has(this.href)) {
        resolveZip({ name: this.download, blob: blobs.get(this.href) });
        return; // keep it in memory instead of downloading it
      }
      return anchorClick.call(this);
    };
    let timer;
    try {
      if (fileBtn.getAttribute("aria-expanded") !== "true") {
        // Typst's menu bar opens on pointerdown; a plain click() does nothing.
        const opts = { bubbles: true, cancelable: true, button: 0, pointerType: "mouse", isPrimary: true };
        fileBtn.dispatchEvent(new PointerEvent("pointerdown", opts));
        fileBtn.dispatchEvent(new MouseEvent("mousedown", opts));
        fileBtn.dispatchEvent(new PointerEvent("pointerup", opts));
        fileBtn.dispatchEvent(new MouseEvent("mouseup", opts));
      }
      const item = await waitForMenuItem("Backup project");
      if (!item) throw new Error('Typst\'s "Backup project" option was not found');
      item.click();
      return await Promise.race([
        zip,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("the project backup took too long")), timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      URL.createObjectURL = createObjectURL;
      HTMLAnchorElement.prototype.click = anchorClick;
    }
  }

  function downloadBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  /** "dir/old_name.ext", or old2_, old3_… if that name is already taken. */
  function oldCopyName(path, taken) {
    const cut = path.lastIndexOf("/") + 1;
    for (let n = 1; ; n++) {
      const name = `${path.slice(0, cut)}old${n > 1 ? n : ""}_${path.slice(cut)}`;
      if (!taken.has(name)) {
        taken.add(name);
        return name;
      }
    }
  }

  /**
   * Applies the chosen safety mode. Returns the extra files to upload with the
   * new ones and a line describing what was done.
   */
  function prepareSafetyCopy(mode, project, uploads, conflicts) {
    const taken = new Set([...project.files.keys(), ...uploads.map((f) => f.name)]);
    const copy = (file, name) => new File([file], name, { type: file.type, lastModified: file.lastModified });

    if (mode === "rename") {
      const extra = conflicts.map((path) => copy(project.files.get(path), oldCopyName(path, taken)));
      return {
        extra,
        note: `The current version of the ${extra.length} overwritten file${extra.length === 1 ? " is" : "s is"} kept as old_<name>.`,
      };
    }
    if (mode === "folder") {
      let folder = `old_${timestamp()}`;
      for (let n = 2; [...taken].some((p) => p.startsWith(`${folder}/`)); n++) folder = `old_${timestamp()}-${n}`;
      // Earlier old_ snapshots are not copied again.
      const files = [...project.files.values()].filter((f) => !/^old\d*_[^/]*\//.test(f.name));
      return {
        extra: files.map((f) => copy(f, `${folder}/${f.name}`)),
        note: `The current project (${files.length} file${files.length === 1 ? "" : "s"}) is copied to ${folder}/.`,
      };
    }
    if (mode === "download") {
      const name = `${project.name.replace(/\.zip$/i, "")}-backup-${timestamp()}.zip`;
      downloadBlob(project.blob, name);
      return { extra: [], note: `Backup downloaded as "${name}". Check it before confirming the upload.` };
    }
    return { extra: [], note: "No copy is kept of the files that are overwritten." };
  }

  /** Asks how to protect the files that will be overwritten. Resolves with a mode id or null. */
  function askSafetyMode(total, conflicts) {
    return new Promise((resolve) => {
      document.querySelector(`[${ATTR}="safety-dialog"]`)?.remove();
      const c = uiColors();
      let chosen = loadSafetyMode();

      const btn = (text, primary, onclick) =>
        h(
          "button",
          {
            type: "button",
            onclick,
            style: {
              font: "inherit",
              padding: "7px 14px",
              borderRadius: "6px",
              cursor: "pointer",
              border: `1px solid ${primary ? c.accent : c.line}`,
              background: primary ? c.accent : "transparent",
              color: primary ? "#fff" : c.fg,
            },
          },
          text,
        );

      const finish = (value) => {
        overlay.remove();
        resolve(value);
      };

      const shown = conflicts.slice(0, 8);
      const list = h(
        "ul",
        { style: { margin: "6px 0 0", padding: "8px 12px 8px 28px", background: c.head, borderRadius: "6px", maxHeight: "140px", overflow: "auto" } },
        shown.map((p) => h("li", {}, h("code", {}, p))),
        conflicts.length > shown.length && h("li", { style: { color: c.muted, listStyle: "none" } }, `… and ${conflicts.length - shown.length} more`),
      );

      const options = SAFETY_MODES.map((m) => {
        const radio = h("input", {
          type: "radio",
          name: "typstext-safety",
          value: m.id,
          checked: m.id === chosen,
          onchange: () => (chosen = m.id),
          style: { margin: "3px 0 0" },
        });
        return h(
          "label",
          { style: { display: "flex", gap: "10px", alignItems: "flex-start", padding: "8px 10px", borderRadius: "6px", cursor: "pointer" } },
          radio,
          h(
            "span",
            {},
            h("span", { style: { fontWeight: "600" } }, m.label, m.id === DEFAULT_SAFETY && h("span", { style: { color: c.muted, fontWeight: "400" } }, " (default)")),
            h("div", { style: { color: c.muted, fontSize: "13px" } }, m.hint),
          ),
        );
      });

      const continueBtn = btn("Continue", true, () => {
        saveSafetyMode(chosen);
        finish(chosen);
      });

      const dialog = h(
        "div",
        {
          role: "dialog",
          "aria-modal": "true",
          "aria-label": "Upload to project root",
          style: {
            background: c.bg,
            color: c.fg,
            font: "14px/1.45 system-ui, sans-serif",
            borderRadius: "10px",
            boxShadow: "0 12px 40px rgba(0,0,0,.35)",
            width: "min(560px, 92vw)",
            maxHeight: "88vh",
            overflow: "auto",
            padding: "16px 20px",
          },
        },
        h("div", { style: { fontSize: "17px", fontWeight: "600" } }, "Upload to project root"),
        h(
          "div",
          { style: { marginTop: "6px" } },
          `${total} file${total === 1 ? "" : "s"} will be uploaded. `,
          h(
            "strong",
            { style: { color: c.warn } },
            `${conflicts.length} existing file${conflicts.length === 1 ? "" : "s"} will be overwritten:`,
          ),
        ),
        list,
        h("div", { style: { margin: "14px 0 4px", fontWeight: "600" } }, "Before overwriting"),
        options,
        h(
          "div",
          { style: { color: c.muted, fontSize: "12px", marginTop: "8px" } },
          "Your choice is remembered for next time. Nothing is uploaded until you confirm in Typst's upload dialog.",
        ),
        h(
          "div",
          { style: { display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "14px" } },
          btn("Cancel", false, () => finish(null)),
          continueBtn,
        ),
      );

      const overlay = h(
        "div",
        {
          [ATTR]: "safety-dialog",
          style: {
            position: "fixed",
            inset: "0",
            zIndex: "2147483646",
            background: "rgba(0,0,0,.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          },
          onmousedown: (e) => {
            if (e.target === overlay) finish(null);
          },
          onkeydown: (e) => {
            e.stopPropagation();
            if (e.key === "Escape") finish(null);
          },
        },
        dialog,
      );
      document.body.appendChild(overlay);
      continueBtn.focus();
    });
  }

  let uploading = false;

  /** Uploads `files` (paths relative to the root) after the chosen safety copy. */
  async function uploadToRoot(files) {
    if (!files.length) return toast("There are no files to upload.", "info");
    if (uploading) return;
    uploading = true;
    try {
      let project;
      const busy = toast("Reading the current project…", "info", 0);
      try {
        const backup = await captureProjectBackup();
        const current = await readZip(new File([backup.blob], backup.name), { unwrap: false });
        project = { name: backup.name, blob: backup.blob, files: new Map(current.map((f) => [f.name, f])) };
      } catch (err) {
        return toast(`Nothing was uploaded: could not read the current project (${err.message}).`, "error", 8000);
      } finally {
        busy.remove();
      }

      const conflicts = files.map((f) => f.name).filter((p) => project.files.has(p));
      if (!conflicts.length) return openUploadDialogWith(files, "No existing file will be overwritten.");

      const mode = await askSafetyMode(files.length, conflicts);
      if (!mode) return;
      const { extra, note } = prepareSafetyCopy(mode, project, files, conflicts);
      await openUploadDialogWith([...files, ...extra], note);
    } finally {
      uploading = false;
    }
  }

  async function uploadFolderAction() {
    const list = await pickFiles({ directory: true });
    if (list?.length) await uploadToRoot(folderFilesToRoot(list));
  }

  async function uploadZipAction() {
    const list = await pickFiles({ accept: ".zip,application/zip" });
    if (!list?.length) return;
    let files;
    const busy = toast("Unzipping…", "info", 0);
    try {
      files = await readZip(list[0]);
    } catch (err) {
      return toast(`Could not read the ZIP: ${err.message}`, "error", 6000);
    } finally {
      busy.remove();
    }
    await uploadToRoot(files);
  }

  const ICONS = {
    folder:
      '<path d="M1.5 3.5h4l1.5 1.5h7.5v8h-13z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" fill="none"/>' +
      '<path d="M8 11.5V7M6 9l2-2 2 2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    zip:
      '<path d="M3.5 1.5h6l3 3v10h-9z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" fill="none"/>' +
      '<path d="M6.5 2v1h1v1h-1v1h1v1h-1v1" stroke="currentColor" stroke-width="1" fill="none"/>' +
      '<rect x="5.75" y="8" width="2.5" height="3" rx=".5" stroke="currentColor" stroke-width="1" fill="none"/>',
  };

  const FILES_BUTTONS = [
    { id: "upload-folder", label: "Upload a folder to the project root (overwrites)", icon: "folder", run: uploadFolderAction },
    { id: "upload-zip", label: "Upload a ZIP to the project root (overwrites)", icon: "zip", run: uploadZipAction },
  ];

  function injectFilesButtons() {
    const upload = document.querySelector('button[aria-label="Upload a new file"]');
    if (!upload || upload.parentElement.querySelector(`[${ATTR}="upload-folder"]`)) return;
    let after = upload;
    for (const b of FILES_BUTTONS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = upload.className;
      btn.setAttribute(ATTR, b.id);
      btn.setAttribute("aria-label", b.label);
      btn.title = b.label;
      btn.style.position = "relative";
      btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${ICONS[b.icon]}</svg>`;
      const dot = extensionMark();
      Object.assign(dot.style, { position: "absolute", top: "2px", right: "2px", marginLeft: "0", width: "4px", height: "4px" });
      btn.appendChild(dot);
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        b.run();
      });
      after.after(btn);
      after = btn;
    }
  }

  // ---------------------------------------------------------------------------
  // Editor context menu
  // ---------------------------------------------------------------------------
  // Right-click in a .typ file: a menu that depends on what is under the
  // pointer (math, text, a package import…) plus cut/copy/paste, format and
  // show in preview. The app exposes no syntax tree (its highlighting comes
  // as plain decorations), so a light lexer below works out the mode.
  // Shift+right-click keeps the browser's menu. View → Editor context menu
  // turns it off (remembered in typst.app's localStorage).

  const EDITOR_MENU_KEY = "typstext:context-menu";
  let editorMenu = true;
  try {
    editorMenu = localStorage.getItem(EDITOR_MENU_KEY) !== "0";
  } catch {
    // storage unavailable: stays on
  }

  function setEditorMenu(value) {
    editorMenu = value;
    try {
      localStorage.setItem(EDITOR_MENU_KEY, value ? "1" : "0");
    } catch {
      // lasts until the page is reloaded
    }
    toast(value ? "Right-click in the editor for Typst actions (Shift+right-click: browser menu)." : "Right-click in the editor shows the browser's menu again.", "info");
  }

  const LINE_KEYWORDS = new Set(["let", "set", "show", "import", "include", "if", "for", "while", "return", "context", "break", "continue"]);
  const isIdentStart = (c) => c !== undefined && /[\p{L}_]/u.test(c);
  const isIdentChar = (c) => c !== undefined && /[\p{L}\p{N}_-]/u.test(c);

  /**
   * What is at `pos` in the Typst source `text`. Follows markup, code (after #
   * and inside brackets) and math, and skips strings, comments and raw text.
   * Returns { mode: "markup" | "math" | "code", math: {from, to} | null,
   * token: {kind: "string" | "comment" | "raw", from, to} | null }; math.to is
   * past the closing $, or -1 if there is none.
   */
  function typstContextAt(text, pos) {
    const n = text.length;
    const stack = [{ mode: "markup", close: null }];
    let snapshot = null;
    let token = null;
    let math = null; // the innermost math frame at pos
    let i = 0;
    const top = () => stack[stack.length - 1];
    const take = () => {
      if (snapshot) return;
      snapshot = stack.slice();
      math = snapshot.findLast((f) => f.mode === "math") ?? null;
    };
    /** Skips the token [from, to); notes it if pos is inside it. */
    const skip = (kind, from, to) => {
      if (!snapshot && pos > from && pos < to) {
        token = { kind, from, to };
        take();
      }
      i = to;
    };
    const stringEnd = (from) => {
      let j = from + 1;
      while (j < n && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      return Math.min(n, j + 1);
    };
    const rawEnd = (from) => {
      let k = 0;
      while (text[from + k] === "`") k++;
      if (k === 2) return from + 2; // empty raw
      const fence = "`".repeat(k >= 3 ? k : 1);
      const e = text.indexOf(fence, from + k);
      return e < 0 ? n : e + fence.length;
    };
    const blockCommentEnd = (from) => {
      let depth = 0;
      let j = from;
      while (j < n) {
        if (text.startsWith("/*", j)) (depth++, (j += 2));
        else if (text.startsWith("*/", j)) {
          j += 2;
          if (--depth === 0) return j;
        } else j++;
      }
      return n;
    };
    /** After "#": what follows decides the frame (call chain, block, keyword line…). */
    const hash = () => {
      const c = text[i + 1];
      if (c === "{") (stack.push({ mode: "code", close: "}" }), (i += 2));
      else if (c === "(") (stack.push({ mode: "code", close: ")" }), (i += 2));
      else if (c === "[") (stack.push({ mode: "markup", close: "]" }), (i += 2));
      else if (c === '"') skip("string", i + 1, stringEnd(i + 1));
      else if (isIdentStart(c)) {
        let j = i + 1;
        while (isIdentChar(text[j])) j++;
        stack.push(LINE_KEYWORDS.has(text.slice(i + 1, j)) ? { mode: "code", close: "line" } : { mode: "expr" });
        i = j;
      } else i++;
    };

    while (i < n) {
      if (!snapshot && i >= pos) take();
      if (snapshot && (!math || math.end !== undefined)) break;
      const f = top();
      const c = text[i];
      // Comments, in every mode ("://" in markup is a URL, not a comment).
      if (c === "/" && text[i + 1] === "/" && !(f.mode === "markup" && text[i - 1] === ":")) {
        const e = text.indexOf("\n", i);
        skip("comment", i, e < 0 ? n : e);
        continue;
      }
      if (c === "/" && text[i + 1] === "*") {
        skip("comment", i, blockCommentEnd(i));
        continue;
      }
      if (f.mode === "expr") {
        // #name.field(args)[content]… : the chain goes on while it is glued.
        if (c === "(") (stack.push({ mode: "code", close: ")" }), i++);
        else if (c === "[") (stack.push({ mode: "markup", close: "]" }), i++);
        else if (c === "." && isIdentStart(text[i + 1])) {
          i++;
          while (isIdentChar(text[i])) i++;
        } else stack.pop();
        continue;
      }
      if (f.mode === "markup") {
        if (c === "\\") i += 2;
        else if (c === "`") skip("raw", i, rawEnd(i));
        else if (c === "$") (stack.push({ mode: "math", close: "$", from: i }), i++);
        else if (c === "#") hash();
        else if (c === "[") (stack.push({ mode: "markup", close: "]" }), i++);
        else if (c === "]" && stack.length > 1) {
          popTo("]");
          i++;
        } else i++;
        continue;
      }
      if (f.mode === "math") {
        if (c === "\\") i += 2;
        else if (c === '"') skip("string", i, stringEnd(i));
        else if (c === "#") hash();
        else if (c === "$") {
          f.end = i + 1;
          stack.pop();
          i++;
        } else i++;
        continue;
      }
      // Code.
      if (c === '"') skip("string", i, stringEnd(i));
      else if (c === "`") skip("raw", i, rawEnd(i));
      else if (c === "[") (stack.push({ mode: "markup", close: "]" }), i++);
      else if (c === "{") (stack.push({ mode: "code", close: "}" }), i++);
      else if (c === "(") (stack.push({ mode: "code", close: ")" }), i++);
      else if (c === "$") (stack.push({ mode: "math", close: "$", from: i }), i++);
      else if (c === "\n" && f.close === "line") stack.pop();
      else if ((c === ")" || c === "}" || c === "]") && stack.length > 1) {
        popTo(c);
        i++;
      } else i++;
    }
    if (!snapshot) take();

    /** Closes frames up to the one that `close` ends (unbalanced code is forgiven). */
    function popTo(close) {
      const at = stack.findLastIndex((fr, k) => k > 0 && fr.close === close);
      if (at > 0) stack.length = at;
    }

    const inner = snapshot[snapshot.length - 1];
    const mode = inner.mode === "expr" ? "code" : inner.mode; // on a #name.call chain
    return {
      mode,
      math: math ? { from: math.from, to: math.end ?? -1 } : null,
      token,
    };
  }

  // --- Typst math → LaTeX (approximate) ------------------------------------------
  const LATEX_SYMBOLS = {
    alpha: "\\alpha", beta: "\\beta", gamma: "\\gamma", delta: "\\delta", epsilon: "\\varepsilon", "epsilon.alt": "\\epsilon",
    zeta: "\\zeta", eta: "\\eta", theta: "\\theta", "theta.alt": "\\vartheta", iota: "\\iota", kappa: "\\kappa", lambda: "\\lambda",
    mu: "\\mu", nu: "\\nu", xi: "\\xi", pi: "\\pi", rho: "\\rho", sigma: "\\sigma", tau: "\\tau", upsilon: "\\upsilon",
    phi: "\\varphi", "phi.alt": "\\phi", chi: "\\chi", psi: "\\psi", omega: "\\omega",
    Gamma: "\\Gamma", Delta: "\\Delta", Theta: "\\Theta", Lambda: "\\Lambda", Xi: "\\Xi", Pi: "\\Pi", Sigma: "\\Sigma",
    Phi: "\\Phi", Psi: "\\Psi", Omega: "\\Omega",
    sum: "\\sum", product: "\\prod", integral: "\\int", "integral.double": "\\iint", "integral.cont": "\\oint",
    infinity: "\\infty", oo: "\\infty", partial: "\\partial", nabla: "\\nabla", dot: "\\cdot", "dot.op": "\\cdot",
    times: "\\times", div: "\\div", "plus.minus": "\\pm", "minus.plus": "\\mp", approx: "\\approx", "eq.not": "\\neq",
    "lt.eq": "\\leq", "gt.eq": "\\geq", in: "\\in", "in.not": "\\notin", subset: "\\subset", "subset.eq": "\\subseteq",
    union: "\\cup", sect: "\\cap", forall: "\\forall", exists: "\\exists", emptyset: "\\emptyset", "arrow.r": "\\to",
    "arrow.l": "\\leftarrow", "arrow.r.double": "\\Rightarrow", "arrow.l.r.double": "\\Leftrightarrow", "arrow.r.long": "\\longrightarrow",
    dots: "\\dots", "dots.h": "\\dots", "dots.c": "\\cdots", "dots.v": "\\vdots", "dots.down": "\\ddots", degree: "^{\\circ}",
    lim: "\\lim", sin: "\\sin", cos: "\\cos", tan: "\\tan", cot: "\\cot", sec: "\\sec", csc: "\\csc", arcsin: "\\arcsin",
    arccos: "\\arccos", arctan: "\\arctan", sinh: "\\sinh", cosh: "\\cosh", tanh: "\\tanh", log: "\\log", ln: "\\ln",
    exp: "\\exp", det: "\\det", max: "\\max", min: "\\min", sup: "\\sup", inf: "\\inf", gcd: "\\gcd", mod: "\\bmod",
    RR: "\\mathbb{R}", NN: "\\mathbb{N}", ZZ: "\\mathbb{Z}", QQ: "\\mathbb{Q}", CC: "\\mathbb{C}", quad: "\\quad",
    dif: "\\,\\mathrm{d}", Dif: "\\,\\mathrm{D}",
  };
  const LATEX_SHORTHANDS = [
    ["<==>", "\\Longleftrightarrow"], ["==>", "\\Longrightarrow"], ["<=>", "\\Leftrightarrow"], ["-->", "\\longrightarrow"],
    ["...", "\\dots"], ["->", "\\to"], ["=>", "\\Rightarrow"], ["<-", "\\leftarrow"], ["<=", "\\leq"], [">=", "\\geq"],
    ["!=", "\\neq"], ["|->", "\\mapsto"], [":=", ":="], ["<<", "\\ll"], [">>", "\\gg"], ["'", "'"],
  ];

  function typstMathToLatex(src) {
    let i = 0;
    const n = src.length;
    const ws = () => {
      while (i < n && /\s/.test(src[i])) i++;
    };
    const unwrap = (a) => (a.group !== undefined ? a.group : a.tex);
    const braced = (a) => `{${unwrap(a)}}`;

    /** A sequence until one of `stops` (not consumed). Handles / ^ _. */
    function seq(stops) {
      const out = [];
      for (;;) {
        ws();
        if (i >= n || stops.includes(src[i])) break;
        const c = src[i];
        if (c === "^" || c === "_") {
          i++;
          ws();
          const arg = atom(stops);
          const base = out.pop() ?? { tex: "{}" };
          out.push({ tex: `${base.tex}${c}${arg ? braced(arg) : "{}"}` });
          continue;
        }
        if (c === "/" && src[i + 1] !== "/") {
          i++;
          ws();
          const den = atom(stops);
          const num = out.pop() ?? { tex: "" };
          out.push({ tex: `\\frac${braced(num)}${den ? braced(den) : "{}"}` });
          continue;
        }
        const a = atom(stops);
        if (!a) break;
        out.push(a);
      }
      return out.map((a) => a.tex).join(" ");
    }

    /** Comma-separated arguments up to ")" (consumed); ";" separates rows. */
    function args() {
      const rows = [[]];
      for (;;) {
        rows[rows.length - 1].push(seq([",", ";", ")"]));
        if (src[i] === ",") i++;
        else if (src[i] === ";") (i++, rows.push([]));
        else {
          if (src[i] === ")") i++;
          break;
        }
      }
      return rows;
    }

    function call(name) {
      const rows = args();
      const a = rows[0];
      const all = rows.flat();
      switch (name) {
        case "frac": return `\\frac{${a[0] ?? ""}}{${a[1] ?? ""}}`;
        case "sqrt": return `\\sqrt{${a[0] ?? ""}}`;
        case "root": return `\\sqrt[${a[0] ?? ""}]{${a[1] ?? ""}}`;
        case "binom": return `\\binom{${a[0] ?? ""}}{${a[1] ?? ""}}`;
        case "abs": return `\\left|${a[0] ?? ""}\\right|`;
        case "norm": return `\\left\\|${a[0] ?? ""}\\right\\|`;
        case "floor": return `\\lfloor ${a[0] ?? ""}\\rfloor`;
        case "ceil": return `\\lceil ${a[0] ?? ""}\\rceil`;
        case "lr": return `\\left${a[0] ?? ""}\\right`;
        case "vec": return `\\begin{pmatrix}${all.join(" \\\\ ")}\\end{pmatrix}`;
        case "mat": return `\\begin{pmatrix}${rows.map((r) => r.join(" & ")).join(" \\\\ ")}\\end{pmatrix}`;
        case "cases": return `\\begin{cases}${all.join(" \\\\ ")}\\end{cases}`;
        case "overline": return `\\overline{${a[0] ?? ""}}`;
        case "underline": return `\\underline{${a[0] ?? ""}}`;
        case "hat": return `\\hat{${a[0] ?? ""}}`;
        case "tilde": return `\\tilde{${a[0] ?? ""}}`;
        case "arrow": return `\\vec{${a[0] ?? ""}}`;
        case "bold": return `\\mathbf{${a[0] ?? ""}}`;
        case "italic": return `\\mathit{${a[0] ?? ""}}`;
        case "upright": return `\\mathrm{${a[0] ?? ""}}`;
        case "cal": return `\\mathcal{${a[0] ?? ""}}`;
        case "bb": return `\\mathbb{${a[0] ?? ""}}`;
        case "op": return `\\operatorname{${a[0]?.replace(/^\\text\{(.*)\}$/, "$1") ?? ""}}`;
        default: {
          const head = LATEX_SYMBOLS[name] ?? (name.length > 1 ? `\\operatorname{${name}}` : name);
          return `${head}(${a.join(", ")})`;
        }
      }
    }

    function atom(stops) {
      ws();
      if (i >= n || stops.includes(src[i])) return null;
      const c = src[i];
      if (c === "(") {
        i++;
        const inner = seq([")"]);
        if (src[i] === ")") i++;
        return { tex: `(${inner})`, group: inner };
      }
      if (c === '"') {
        let j = i + 1;
        while (j < n && src[j] !== '"') j += src[j] === "\\" ? 2 : 1;
        const t = src.slice(i + 1, j).replace(/\\(.)/g, "$1");
        i = j + 1;
        return { tex: `\\text{${t}}` };
      }
      if (c === "\\") {
        const next = src[i + 1];
        i += 2;
        if (next === undefined || /\s/.test(next)) return { tex: "\\\\" };
        return { tex: /[{}$%&#_]/.test(next) ? `\\${next}` : next };
      }
      if (/\d/.test(c)) {
        const m = /^\d+(\.\d+)?/.exec(src.slice(i));
        i += m[0].length;
        return { tex: m[0] };
      }
      if (/\p{L}/u.test(c)) {
        // In math "_" is a subscript, not part of a name.
        const m = /^\p{L}[\p{L}\p{N}]*(\.\p{L}[\p{L}\p{N}]*)*/u.exec(src.slice(i));
        let name = m[0];
        // A field chain is only one name if Typst knows it as one (arrow.r…).
        if (name.includes(".") && !(name in LATEX_SYMBOLS)) name = name.split(".")[0];
        i += name.length;
        if (src[i] === "(" && name.length > 1) {
          i++;
          return { tex: call(name) };
        }
        if (name in LATEX_SYMBOLS) return { tex: LATEX_SYMBOLS[name] };
        return { tex: name.length > 1 ? `\\mathrm{${name}}` : name };
      }
      if (c === "#") {
        // Code in math: copied as text.
        let j = i + 1;
        while (j < n && /[\p{L}\p{N}_.\-]/u.test(src[j])) j++;
        const t = src.slice(i + 1, j);
        i = j;
        return { tex: `\\text{${t}}` };
      }
      for (const [s, tex] of LATEX_SHORTHANDS) {
        if (src.startsWith(s, i)) {
          i += s.length;
          return { tex };
        }
      }
      i++;
      if (c === "{" || c === "}") return { tex: `\\${c}` };
      if (c === "&") return { tex: "&" };
      return { tex: c };
    }

    const out = seq([]);
    return out.replace(/\s+/g, " ").replace(/ ([,;)\]}^_']) ?/g, "$1").replace(/([({[]) /g, "$1").trim();
  }

  // --- Edits ---------------------------------------------------------------------
  /** The selection if there is one, else the word at `pos` (or an empty range at pos). */
  function targetRange(view, pos) {
    const sel = view.state.selection.main;
    if (!sel.empty) return { from: sel.from, to: sel.to };
    const word = view.state.wordAt(pos);
    return word ? { from: word.from, to: word.to } : { from: pos, to: pos };
  }

  /** Puts `before`/`after` around the range; the selection ends inside or at `caret`. */
  function wrapRange(view, { from, to }, before, after, caret = null) {
    const text = view.state.sliceDoc(from, to);
    const anchor = caret !== null ? from + caret(text) : from + before.length;
    view.dispatch({
      changes: { from, to, insert: `${before}${text}${after}` },
      selection: caret !== null || from === to ? { anchor } : { anchor, head: anchor + text.length },
      userEvent: "input",
      scrollIntoView: true,
    });
  }

  /** Runs Typst's own toolbar toggle (Bold, List…) on the range; `fallback` if it is not there. */
  function typstToggle(view, label, range, fallback) {
    const button = editorToolbarButton(view.dom, label);
    if (!button || button.disabled) return fallback();
    const sel = view.state.selection.main;
    if (range && (range.from !== sel.from || range.to !== sel.to)) view.dispatch({ selection: { anchor: range.from, head: range.to } });
    button.click();
    view.focus();
  }

  /** Replaces the heading/list marker of every selected line with `marker` ("" for none). */
  function setLineMarker(view, marker) {
    const { state } = view;
    const sel = state.selection.main;
    const changes = [];
    const first = state.doc.lineAt(sel.from).number;
    const last = state.doc.lineAt(sel.to).number;
    for (let k = first; k <= last; k++) {
      const line = state.doc.line(k);
      if (k > first && !line.text.trim()) continue;
      const m = /^(\s*)(=+\s+|[-+]\s+|\/\s+)?/.exec(line.text);
      const from = line.from + m[1].length;
      changes.push({ from, to: from + (m[2]?.length ?? 0), insert: marker });
    }
    view.dispatch({ changes, userEvent: "input", scrollIntoView: true });
  }

  function headingLevel(view, pos) {
    const m = /^\s*(=+)\s/.exec(view.state.doc.lineAt(pos).text);
    return m ? m[1].length : 0;
  }

  async function clipboardAction(view, kind) {
    const sel = view.state.selection.main;
    try {
      if (kind === "paste") {
        const text = await navigator.clipboard.readText();
        if (text) view.dispatch(view.state.replaceSelection(text), { userEvent: "input.paste", scrollIntoView: true });
      } else {
        await navigator.clipboard.writeText(view.state.sliceDoc(sel.from, sel.to));
        if (kind === "cut") view.dispatch({ changes: { from: sel.from, to: sel.to }, userEvent: "delete.cut", scrollIntoView: true });
      }
    } catch {
      const keys = { cut: "X", copy: "C", paste: "V" };
      toast(`The browser did not allow it: use ${MOD_KEY}-${keys[kind]}.`, "error");
    }
    view.focus();
  }

  const MOD_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? "Cmd" : "Ctrl";

  function showInPreview(view) {
    const button = scrollToCursorButton(view.dom);
    if (button) return button.click();
    const pv = currentPreview();
    if (pv && activeTypstPath()) pv.scrollToCursor?.({ highlight: true })?.catch?.(() => {});
    else toast("The preview is not open.", "info");
  }

  // --- Entries -------------------------------------------------------------------
  function mathEntries(view, pos, math) {
    const ro = view.state.readOnly;
    const closed = math.to > math.from;
    const inner = closed ? view.state.sliceDoc(math.from + 1, math.to - 1) : "";
    const block = closed && /^\s/.test(inner) && /\s$/.test(inner) && inner.trim() !== "";
    const labelled = closed && /^[ \t]*<[^>\s]+>/.test(view.state.sliceDoc(math.to, math.to + 80));
    const wrap = (name, two = false) => () => {
      const r = targetRange(view, pos);
      // Empty: the caret goes to the first slot; else after the wrapped text
      // (in a fraction, into the denominator).
      wrapRange(view, r, `${name}(`, two ? ", )" : ")", (t) => (t ? name.length + 1 + t.length + (two ? 2 : 1) : name.length + 1));
    };
    return [
      { heading: "Math" },
      {
        label: block ? "Make inline equation" : "Make block equation",
        disabled: ro || !closed || !inner.trim(),
        hint: block ? "$ x $ → $x$" : "$x$ → $ x $",
        run: () => {
          const body = inner.trim();
          view.dispatch({
            changes: { from: math.from, to: math.to, insert: block ? `$${body.replace(/\s*\n\s*/g, " ")}$` : `$ ${body} $` },
            userEvent: "input",
            scrollIntoView: true,
          });
        },
      },
      {
        label: "Wrap in",
        disabled: ro,
        submenu: [
          { label: "Fraction", keybind: "frac(·, )", run: wrap("frac", true) },
          { label: "Square root", keybind: "sqrt(·)", run: wrap("sqrt") },
          { label: "Vector", keybind: "vec(·)", run: wrap("vec") },
          { label: "Absolute value", keybind: "abs(·)", run: wrap("abs") },
          { label: "Norm", keybind: "norm(·)", run: wrap("norm") },
          { label: "Parentheses", keybind: "lr((·))", run: () => wrapRange(view, targetRange(view, pos), "lr((", "))") },
        ],
      },
      {
        label: "Add label",
        disabled: ro || !closed || labelled,
        hint: labelled ? "This equation already has a label" : "Adds <eq:…> after the equation, to refer to it with @eq:…",
        run: () => {
          view.dispatch({
            changes: { from: math.to, insert: " <eq:>" },
            selection: { anchor: math.to + 5 },
            userEvent: "input",
            scrollIntoView: true,
          });
        },
      },
      {
        label: "Copy as LaTeX",
        disabled: !closed,
        hint: "Approximate: common functions and symbols are translated",
        run: async () => {
          const latex = typstMathToLatex(inner);
          try {
            await navigator.clipboard.writeText(latex);
            toast(`Copied: ${latex.length > 80 ? `${latex.slice(0, 80)}…` : latex}`, "success");
          } catch {
            toast("The browser did not allow copying to the clipboard.", "error");
          }
        },
      },
    ];
  }

  function textEntries(view, pos) {
    const ro = view.state.readOnly;
    const r = targetRange(view, pos);
    const level = headingLevel(view, pos);
    const marker = (m) => () => setLineMarker(view, m);
    return [
      { heading: "Text" },
      { label: "Bold", keybind: "*·*", disabled: ro, run: () => typstToggle(view, "Toggle strong / bold text", r, () => wrapRange(view, r, "*", "*")) },
      { label: "Italic", keybind: "_·_", disabled: ro, run: () => typstToggle(view, "Toggle emphasized / italic text", r, () => wrapRange(view, r, "_", "_")) },
      { label: "Underline", disabled: ro, run: () => typstToggle(view, "Toggle underlined text", r, () => wrapRange(view, r, "#underline[", "]")) },
      { label: "Highlight", keybind: "#highlight", disabled: ro, run: () => wrapRange(view, r, "#highlight[", "]") },
      {
        label: "Text style…",
        keybind: "#text(…)",
        disabled: ro,
        hint: "Wraps it in #text()[…] with the caret in the parentheses, for size, fill, font…",
        run: () => wrapRange(view, r, "#text()[", "]", () => 6),
      },
      { separator: true },
      {
        label: "Heading",
        disabled: ro,
        submenu: [
          ...[1, 2, 3, 4].map((k) => ({ label: `Heading ${k}`, keybind: "=".repeat(k), checked: level === k, run: marker(`${"=".repeat(k)} `) })),
          { separator: true },
          { label: "Normal text", checked: level === 0, run: marker("") },
        ],
      },
      { label: "Bulleted list", keybind: "-", disabled: ro, run: () => typstToggle(view, "Toggle list", null, marker("- ")) },
      { label: "Numbered list", keybind: "+", disabled: ro, run: () => typstToggle(view, "Toggle enumeration", null, marker("+ ")) },
      { separator: true },
      { label: "Turn into math", keybind: "$·$", disabled: ro, run: () => wrapRange(view, r, "$", "$") },
    ];
  }

  function codeEntries(view, ctx) {
    const t = ctx.token;
    if (t?.kind !== "string") return [];
    const m = /^"@(preview|local)\/([a-z0-9][a-z0-9_-]*):(\d+\.\d+\.\d+)"$/.exec(view.state.sliceDoc(t.from, t.to));
    if (!m) return [];
    const pkg = { namespace: m[1], name: m[2], version: m[3] };
    return [
      { heading: `@${pkg.namespace}/${pkg.name}` },
      { label: "Package versions…", keepFocus: true, run: () => showVersionsDialog(view, pkg) },
      { label: "Check package updates…", keepFocus: true, run: checkPackagesAction },
    ];
  }

  function editorMenuEntries(view, pos) {
    const ctx = typstContextAt(view.state.doc.toString(), pos);
    const ro = view.state.readOnly;
    const empty = view.state.selection.main.empty;
    let specific = [];
    if (ctx.token?.kind === "comment" || ctx.token?.kind === "raw") specific = [];
    else if (ctx.mode === "math" && ctx.math) specific = mathEntries(view, pos, ctx.math);
    else if (ctx.mode === "markup") specific = textEntries(view, pos);
    else specific = codeEntries(view, ctx);
    const comment = editorToolbarButton(view.dom, "Add comment");
    // Names: in code and math, not inside strings, comments or raw text.
    const named = !ctx.token && ctx.mode !== "markup" && identifierAt(view.state, pos);
    return [
      ...specific,
      named && { separator: true },
      named && { label: "Go to definition", hint: `Shows where ${named.name} is defined, without leaving this file`, keepFocus: true, run: () => goToDefinition(view, pos) },
      { separator: true },
      { label: "Cut", keybind: `${MOD_KEY}-X`, disabled: ro || empty, run: () => clipboardAction(view, "cut") },
      { label: "Copy", keybind: `${MOD_KEY}-C`, disabled: empty, run: () => clipboardAction(view, "copy") },
      { label: "Paste", keybind: `${MOD_KEY}-V`, disabled: ro, run: () => clipboardAction(view, "paste") },
      { separator: true },
      { label: empty ? "Format document" : "Format selection", keybind: "Shift-Alt-F", disabled: ro, run: formatAction },
      { label: "Show in preview", run: () => showInPreview(view) },
      comment && { label: "Add comment", keepFocus: true, disabled: comment.disabled, run: () => comment.click() },
    ];
  }

  document.addEventListener(
    "contextmenu",
    (e) => {
      if (!editorMenu || e.shiftKey || !(e.target instanceof Element) || !e.target.closest(".cm-content")) return;
      const view = viewFrom(e.target);
      if (!view || !isTypstFile()) return;
      const keyboard = !e.clientX && !e.clientY;
      const pos = keyboard ? view.state.selection.main.head : view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos === null || pos === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      // Like other editors: a right-click outside the selection moves the caret there.
      const sel = view.state.selection.main;
      if (sel.empty || pos < sel.from || pos > sel.to) view.dispatch({ selection: { anchor: pos } });
      let x = e.clientX;
      let y = e.clientY;
      if (keyboard) {
        const c = view.coordsAtPos(pos);
        x = c?.left ?? 0;
        y = c?.bottom ?? 0;
      }
      openContextMenu(x, y, editorMenuEntries(view, pos), {
        label: "Editor",
        onClose: ({ restoreFocus }) => restoreFocus && view.focus(),
      });
    },
    true,
  );

  // ---------------------------------------------------------------------------
  // Go to definition and problem navigation
  // ---------------------------------------------------------------------------
  // Both ask the app's compiler (see docs/typst-app-api.md). definition(path,
  // cursor, side) answers {kind: "source", path, pos} (a project file, or a
  // file inside a package, then without saying which package and with an
  // unreliable pos) or {kind: "url", url} (Typst's documentation). The
  // definition is shown in a dialog, so the user keeps their place: the code
  // around it, or the documentation page. Problems are the app's live
  // diagnostics (ui.diagnostics.live: {severity, path, range, message}).

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /** The project's files by path: Map<path, {id, doc: Y.Doc}> (empty if unknown). */
  function projectFiles() {
    try {
      const files = editorCtx()?.compiler?.world?.files?.get?.();
      return files?.byName instanceof Map ? files.byName : new Map();
    } catch {
      return new Map();
    }
  }

  function projectFileText(file) {
    try {
      const text = file?.doc?.getText?.("text")?.toString();
      return typeof text === "string" ? text : null;
    } catch {
      return null;
    }
  }

  /** Opens a project file in the editor and selects [from, to). */
  async function revealInProject(path, from, to = from) {
    const file = projectFiles().get(path);
    const ui = editorCtx()?.ui;
    if (!file || typeof ui?.setSlice !== "function") return toast(`Could not open ${path}.`, "error");
    let view = getEditorView();
    if (activeTypstPath() !== path) {
      const before = view;
      ui.setSlice({ activeFile: file.id });
      // The app replaces the editor: wait for the new one.
      for (let i = 0; i < 80; i++) {
        await wait(25);
        view = getEditorView();
        if (view && view !== before && view.dom.isConnected) break;
      }
    }
    if (!view) return;
    const len = view.state.doc.length;
    const a = Math.max(0, Math.min(from, len));
    const b = Math.max(a, Math.min(to, len));
    view.dispatch({ selection: { anchor: a, head: b }, scrollIntoView: true });
    view.focus();
  }

  /** The identifier around `pos`: {from, to, name} or null. */
  function identifierAt(state, pos) {
    const line = state.doc.lineAt(pos);
    const text = line.text;
    let s = pos - line.from;
    let e = s;
    while (s > 0 && isIdentChar(text[s - 1])) s--;
    while (e < text.length && isIdentChar(text[e])) e++;
    while (s < e && !isIdentStart(text[s])) s++; // a name starts with a letter or _
    while (e > s && text[e - 1] === "-") e--; // and does not end with -
    return e > s ? { from: line.from + s, to: line.from + e, name: text.slice(s, e) } : null;
  }

  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  /** Offset of `let <name>` in Typst source, or -1. */
  function findLet(text, name) {
    const m = new RegExp(`(^|[^\\p{L}\\p{N}_-])let\\s+${escapeRe(name)}(?![\\p{L}\\p{N}_-])`, "mu").exec(text);
    return m ? m.index + m[1].length : -1;
  }

  async function goToDefinition(view, pos) {
    const core = editorCtx()?.compiler?.core;
    const path = activeTypstPath();
    const word = identifierAt(view.state, pos);
    if (typeof core?.definition !== "function" || !path) return toast("Go to definition is not available here.", "error");
    if (!word) return toast("Put the cursor on a name.", "info");
    let def = null;
    try {
      def = await core.definition(path, word.from, 1);
    } catch {
      // no answer: same as no definition
    }
    if (def?.kind === "url" && typeof def.url === "string" && def.url.startsWith("/")) return showDocsDialog(word.name, def.url);
    if (def?.kind !== "source" || typeof def.path !== "string") return toast(`No definition found for ${word.name}.`, "info");

    const file = projectFiles().get(def.path);
    const text = file ? projectFileText(file) : null;
    if (text !== null) {
      let at = Number.isInteger(def.pos) && def.pos < text.length ? def.pos : findLet(text, word.name);
      const spans = await highlightSource(text, def.path);
      return showDefinitionDialog({ name: word.name, path: def.path, text, at: Math.max(at, 0), open: true, spans });
    }
    // In a package: the answer does not say which one, so look for the file
    // in the packages this document imports.
    const busy = toast(`Looking for ${word.name} in the imported packages…`, "info", 0);
    try {
      const pkgs = findPackages(view.state.doc.toString());
      const found = await Promise.all(
        pkgs.map(async (p) => {
          try {
            const files = await packageFiles(p.namespace, p.name, p.version);
            const f = files.find((x) => x.path === def.path);
            return f ? { pkg: p, text: new TextDecoder().decode(f.data) } : null;
          } catch {
            return null;
          }
        }),
      );
      const hits = found.filter(Boolean);
      const hit = hits.find((x) => findLet(x.text, word.name) >= 0) ?? hits[0];
      busy.remove?.();
      if (!hit) return toast(`${word.name} is defined in ${def.path}, inside a package.`, "info", 6000);
      const spans = await highlightSource(hit.text, null);
      showDefinitionDialog({
        name: word.name,
        path: def.path,
        pkg: `@${hit.pkg.namespace}/${hit.pkg.name}:${hit.pkg.version}`,
        text: hit.text,
        at: Math.max(findLet(hit.text, word.name), 0),
        open: false,
        spans,
      });
    } finally {
      busy.remove?.();
    }
  }

  // --- Syntax colours for the definition dialog --------------------------------
  // The app colours code with Typst's highlighter, whose tags it styles with
  // global classes (.typ-func, .typ-str…, with the theme's colour variables).
  // For project files the compiler highlights them itself (core.highlight:
  // [from, to, tag] triples, UTF-16 offsets, tag names from core.tags()). The
  // compiler cannot read package files, so for those the tree from typstyle's
  // parser (the same typst-syntax) is tagged here with the rules of
  // typst-syntax's highlight.rs.

  /** Reads a Rust debug string literal starting at s[i] === '"': [value, index after it]. */
  function readRustString(s, i) {
    let out = "";
    for (i++; i < s.length; i++) {
      const ch = s[i];
      if (ch === '"') return [out, i + 1];
      if (ch !== "\\") {
        out += ch;
        continue;
      }
      const e = s[++i];
      if (e === "n") out += "\n";
      else if (e === "t") out += "\t";
      else if (e === "r") out += "\r";
      else if (e === "0") out += "\0";
      else if (e === "u" && s[i + 1] === "{") {
        const end = s.indexOf("}", i);
        out += String.fromCodePoint(parseInt(s.slice(i + 2, end), 16));
        i = end;
      } else out += e; // \\ \" \'
    }
    throw new Error("unterminated string");
  }

  /** Leaves of typstyle's parse() dump, with offsets and parents: {kind, text, from, to, parent, i}[]. */
  function syntaxLeaves(dump) {
    const root = { kind: "Root", children: [], parent: null };
    const stack = [root];
    const leaves = [];
    let pos = 0;
    const addLeaf = (kind, text) => {
      const leaf = { kind, text, from: pos, to: pos + text.length, parent: stack.at(-1), i: leaves.length };
      pos = leaf.to;
      stack.at(-1).children.push(leaf);
      leaves.push(leaf);
    };
    for (const raw of dump.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      if (line === "]," || line === "]") {
        stack.pop();
        continue;
      }
      // An inner node: "Kind: len [" opens it, "Kind: len []," or, when empty
      // (the Markup of `[]`), "Kind: 0," is complete on its line.
      const inner = /^(\w+): \d+(?: \[(\])?)?,?$/.exec(line);
      if (inner) {
        const node = { kind: inner[1], children: [], parent: stack.at(-1) };
        stack.at(-1).children.push(node);
        if (line.includes("[") && !inner[2]) stack.push(node);
        continue;
      }
      const leaf = /^(\w+): (?=")/.exec(line);
      if (leaf) {
        addLeaf(leaf[1], readRustString(line, leaf[0].length)[0]);
        continue;
      }
      if (line.startsWith("Error: { text: ")) {
        addLeaf("Error", readRustString(line, "Error: { text: ".length)[0]);
        continue;
      }
      throw new Error(`unexpected syntax dump line: ${line.slice(0, 40)}`);
    }
    return leaves;
  }

  const SYNTAX_TAGS = {
    LineComment: "comment",
    BlockComment: "comment",
    Escape: "escape",
    Shorthand: "escape",
    Linebreak: "escape",
    MathShorthand: "escape",
    Link: "link",
    Label: "label",
    RefMarker: "ref",
    ListMarker: "marker",
    EnumMarker: "marker",
    TermMarker: "marker",
    Dollar: "math-delim",
    MathAlignPoint: "math-op",
    Root: "math-op",
    Hat: "math-op",
    Prime: "math-op",
    Int: "num",
    Float: "num",
    Numeric: "num",
    Str: "str",
    Error: "error",
  };
  for (const k of ["LeftBrace", "RightBrace", "LeftBracket", "RightBracket", "LeftParen", "RightParen", "Comma", "Semicolon", "Colon", "Dot"])
    SYNTAX_TAGS[k] = "punct";
  for (const k of ["Plus", "Minus", "Eq", "EqEq", "ExclEq", "Lt", "LtEq", "Gt", "GtEq", "PlusEq", "HyphEq", "StarEq", "SlashEq", "Dots", "Arrow"])
    SYNTAX_TAGS[k] = "op";
  for (const k of ["Not", "And", "Or", "None", "Auto", "Let", "Set", "Show", "Context", "If", "Else", "For", "In", "While", "Break", "Continue", "Return", "Import", "Include", "As", "Bool"])
    SYNTAX_TAGS[k] = "key";
  // Markup that styles everything inside it (extra classes on its leaves).
  const SYNTAX_SPANS = { Strong: "strong", Emph: "emph", Heading: "heading", Raw: "raw", Link: "link", Label: "label", Ref: "ref" };

  function leftmostLeaf(node) {
    while (node.children) {
      if (!node.children.length) return null;
      node = node.children[0];
    }
    return node;
  }

  /** The tag typst-syntax gives a leaf, or null. */
  function leafTag(leaf, leaves) {
    const parent = leaf.parent?.kind;
    switch (leaf.kind) {
      case "Ident":
      case "MathIdent":
        return identTag(leaf, leaves);
      case "Hash": {
        const siblings = leaf.parent.children;
        const next = siblings[siblings.indexOf(leaf) + 1];
        const first = next && leftmostLeaf(next);
        return first ? leafTag(first, leaves) : null;
      }
      case "Star":
        return parent === "Strong" ? null : "op";
      case "Underscore":
        return parent === "MathAttach" ? "math-op" : null;
      case "Slash":
        return parent === "MathFrac" ? "math-op" : "op";
      default:
        return SYNTAX_TAGS[leaf.kind] ?? null;
    }
  }

  function identTag(leaf, leaves) {
    const next = leaves[leaf.i + 1];
    if (
      next &&
      next.from === leaf.to &&
      ((next.kind === "LeftParen" && (next.parent.kind === "Args" || next.parent.kind === "Params")) ||
        (next.kind === "LeftBracket" && next.parent.kind === "ContentBlock"))
    )
      return "func";
    if (leaf.kind === "MathIdent") return "pol";
    let ancestor = leaf;
    while (ancestor.parent?.kind === "FieldAccess") ancestor = ancestor.parent;
    if (ancestor.parent?.kind === "ShowRule" && (next?.kind === "Colon" || leaves[leaf.i - 1]?.kind === "Colon")) return "func";
    const first = leftmostLeaf(ancestor);
    if (first && leaves[first.i - 1]?.kind === "Hash") return "pol";
    const prev = leaves[leaf.i - 1];
    if (prev?.kind === "Dot") {
      const before = leaves[prev.i - 1];
      if (before && (before.kind === "Ident" || before.kind === "MathIdent")) return identTag(before, leaves);
    }
    return null;
  }

  /** [from, to, "typ-x typ-y"] for the source of `dump`. */
  function tagSyntax(dump) {
    const leaves = syntaxLeaves(dump);
    const out = [];
    for (const leaf of leaves) {
      const classes = [];
      const own = leafTag(leaf, leaves);
      if (own) classes.push(own);
      for (let n = leaf.parent; n; n = n.parent) {
        const span = SYNTAX_SPANS[n.kind];
        if (span && !classes.includes(span)) classes.push(span);
      }
      if (classes.length) out.push([leaf.from, leaf.to, classes.map((t) => `typ-${t}`).join(" ")]);
    }
    return out;
  }

  /** Coloured spans of a source: [from, to, className][] (empty if it cannot). */
  async function highlightSource(text, projectPath) {
    const core = editorCtx()?.compiler?.core;
    if (projectPath && typeof core?.highlight === "function" && typeof core.tags === "function") {
      try {
        const [{ data }, { names }] = await Promise.all([core.highlight(projectPath), core.tags()]);
        const out = [];
        for (let i = 0; i + 2 < data.length; i += 3) if (names[data[i + 2]]) out.push([data[i], data[i + 1], names[data[i + 2]]]);
        if (out.length || !text.trim()) return out; // nothing: falls back to the parser
      } catch {
        // falls back to the parser
      }
    }
    try {
      return tagSyntax(await callExtension("syntaxTree", { text }, 20000));
    } catch {
      return [];
    }
  }

  /** The line's text as nodes, coloured with the spans that touch it. */
  function colouredLine(text, lineFrom, spans, startIndex) {
    const lineTo = lineFrom + text.length;
    const nodes = [];
    let pos = lineFrom;
    let i = startIndex;
    while (i < spans.length && spans[i][1] <= lineFrom) i++;
    for (let j = i; j < spans.length && spans[j][0] < lineTo; j++) {
      const from = Math.max(spans[j][0], lineFrom);
      const to = Math.min(spans[j][1], lineTo);
      if (from < pos || to <= from) continue; // overlapping spans: the first wins
      if (from > pos) nodes.push(text.slice(pos - lineFrom, from - lineFrom));
      nodes.push(h("span", { className: spans[j][2] }, text.slice(from - lineFrom, to - lineFrom)));
      pos = to;
    }
    if (pos < lineTo) nodes.push(text.slice(pos - lineFrom));
    return { nodes, next: i };
  }

  const DEF_CONTEXT_LINES = 300; // shown around the definition in a long file

  /** Read-only view of the code around a definition. */
  function showDefinitionDialog({ name, path, pkg, text, at, open, spans = [] }) {
    const { dialog, close, c } = openModal({ id: "definition", label: `Definition of ${name}`, width: "860px" });
    const lines = text.split("\n");
    let line = 0;
    for (let i = 0, off = 0; i < lines.length; off += lines[i].length + 1, i++) {
      if (off + lines[i].length >= at) {
        line = i;
        break;
      }
    }
    const first = Math.max(0, line - DEF_CONTEXT_LINES);
    const last = Math.min(lines.length, line + DEF_CONTEXT_LINES);
    const mono = '13px/1.5 "JetBrains Mono", "Cascadia Mono", Consolas, monospace';
    let target = null;
    const rows = [];
    spans.sort((a, b) => a[0] - b[0]);
    let off = 0;
    for (let i = 0; i < first; i++) off += lines[i].length + 1;
    let spanIndex = 0;
    for (let i = first; i < last; off += lines[i].length + 1, i++) {
      const { nodes, next } = colouredLine(lines[i], off, spans, spanIndex);
      spanIndex = next;
      const row = h(
        "div",
        { style: { display: "flex", background: i === line ? c.head : "transparent" } },
        h("span", { style: { color: c.muted, minWidth: "4ch", textAlign: "right", paddingRight: "12px", userSelect: "none", flex: "none" } }, String(i + 1)),
        h("span", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } }, nodes.length ? nodes : " "),
      );
      if (i === line) target = row;
      rows.push(row);
    }
    const code = h("div", { style: { font: mono, padding: "8px 16px 8px 4px", overflow: "auto", flex: "1", minHeight: "0" } }, rows);
    dialog.append(
      h(
        "div",
        { style: { padding: "14px 18px 10px", borderBottom: `1px solid ${c.line}` } },
        h("div", { style: { fontWeight: "600", fontSize: "15px" } }, name),
        h("div", { style: { color: c.muted, fontSize: "12px" } }, `${pkg ? `${pkg} · ` : ""}${path}:${line + 1}`),
      ),
      code,
      h(
        "div",
        { style: { display: "flex", justifyContent: "flex-end", gap: "8px", padding: "10px 18px", borderTop: `1px solid ${c.line}` } },
        open &&
          makeButton(c, "Open file", false, () => {
            close();
            revealInProject(path, at, at + name.length);
          }),
        makeButton(c, "Close", true, close),
      ),
    );
    dialog.style.height = "min(640px, 88vh)";
    target?.scrollIntoView({ block: "center" });
  }

  const DOCS_CSS = (c) => `
:host { all: initial; }
.docs { font: 14px/1.55 system-ui, sans-serif; color: ${c.fg}; }
h1 { font-size: 22px; margin: 0 0 12px; }
h2 { font-size: 17px; margin: 22px 0 8px; }
h3, h4 { font-size: 15px; margin: 18px 0 6px; }
p, ul, ol { margin: 0 0 10px; }
a { color: ${c.accent}; }
code, pre { font: 12.5px/1.5 "JetBrains Mono", "Cascadia Mono", Consolas, monospace; }
code { background: ${c.head}; padding: 1px 4px; border-radius: 4px; }
pre { background: ${c.head}; padding: 10px 12px; border-radius: 6px; overflow: auto; margin: 0 0 10px; }
pre code { background: none; padding: 0; }
.previewed-code { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: start; margin: 0 0 12px; }
.previewed-code img, img { max-width: 100%; background: #fff; border-radius: 4px; }
table { border-collapse: collapse; margin: 0 0 12px; }
th, td { border: 1px solid ${c.line}; padding: 4px 8px; text-align: left; vertical-align: top; }
details summary { cursor: pointer; }
svg { max-width: 18px; max-height: 18px; }
`;

  /** Typst's documentation page for a name of the standard library. */
  async function showDocsDialog(name, docPath) {
    const url = new URL(`/docs${docPath}`, location.origin);
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    const { dialog, close, c } = openModal({ id: "definition", label: `Documentation of ${name}`, width: "860px" });
    const host = h("div", { style: { overflow: "auto", flex: "1", minHeight: "0", padding: "16px 22px" } });
    const shadow = host.attachShadow({ mode: "open" });
    shadow.append(h("style", {}, DOCS_CSS(c)), h("div", { className: "docs" }, "Loading the documentation…"));
    dialog.append(
      host,
      h(
        "div",
        { style: { display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "8px", padding: "10px 18px", borderTop: `1px solid ${c.line}` } },
        h("a", { href: url.href, target: "_blank", rel: "noopener", style: { color: c.accent, marginRight: "auto" } }, "Open in a new tab"),
        makeButton(c, "Close", true, close),
      ),
    );
    dialog.style.height = "min(680px, 88vh)";
    try {
      // Same origin (typst.app sends X-Frame-Options: DENY, so no iframe): the
      // page is parsed inertly and only its article is shown, without scripts.
      const res = await fetch(url.href, { credentials: "omit" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      const main = doc.querySelector("main");
      if (!main) throw new Error("unexpected page");
      main.querySelectorAll("script, style, link, iframe, object, embed, form, button, .breadcrumbs, [class*='tooltip']").forEach((el) => el.remove());
      for (const el of main.querySelectorAll("*")) {
        for (const attr of [...el.attributes]) if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
        if (el.hasAttribute("href")) {
          const abs = new URL(el.getAttribute("href"), url);
          if (!/^https?:$/.test(abs.protocol)) el.removeAttribute("href");
          else {
            el.setAttribute("href", abs.href);
            el.setAttribute("target", "_blank");
            el.setAttribute("rel", "noopener");
          }
        }
        if (el.hasAttribute("src")) el.setAttribute("src", new URL(el.getAttribute("src"), url).href);
        el.removeAttribute("srcset");
      }
      const box = shadow.querySelector(".docs");
      box.replaceChildren(...[...main.childNodes].map((n) => document.importNode(n, true)));
    } catch (err) {
      shadow.querySelector(".docs").textContent = `Could not load the documentation (${err.message}).`;
    }
  }

  /** Errors and warnings in project files, in file and position order. */
  function currentProblems() {
    let live;
    try {
      live = editorCtx()?.ui?.get?.()?.diagnostics?.live;
    } catch {
      live = null;
    }
    const files = projectFiles();
    return (Array.isArray(live) ? live : [])
      .filter((d) => (d?.severity === "error" || d?.severity === "warning") && files.has(d.path) && Number.isInteger(d.range?.start))
      .sort((a, b) => (a.path === b.path ? a.range.start - b.range.start : a.path < b.path ? -1 : 1));
  }

  async function goToProblem(step) {
    const list = currentProblems();
    if (!list.length) return toast("No errors or warnings.", "info");
    const here = { path: activeTypstPath() ?? "", pos: getEditorView()?.state.selection.main.from ?? 0 };
    const cmp = (d) => (d.path === here.path ? d.range.start - here.pos : d.path < here.path ? -1 : 1);
    let i = step > 0 ? list.findIndex((d) => cmp(d) > 0) : list.findLastIndex((d) => cmp(d) < 0);
    if (i === -1) i = step > 0 ? 0 : list.length - 1; // wraps around
    const d = list[i];
    await revealInProject(d.path, d.range.start, Number.isInteger(d.range.end) ? d.range.end : d.range.start);
    toast(`${d.severity === "error" ? "Error" : "Warning"} ${i + 1} of ${list.length}: ${d.message}`, d.severity === "error" ? "error" : "info", 6000);
  }

  // ---------------------------------------------------------------------------
  // Folder cards on the dashboard
  // ---------------------------------------------------------------------------
  // Typst writes each folder's name in 32 px at the bottom left of its card, on
  // one line and cut at the right edge. Here the name keeps Typst's look but is
  // centred on the front of the folder, fainter, and shrunk until it fits
  // whole; a name too long even at 15 px wraps onto several lines.

  const FOLDER_PAGE = '[class*="_folder_"][data-navigates-to] > a[class*="_page_"]';
  const FOLDER_NAME = `${FOLDER_PAGE} > span[aria-hidden]`;
  const FOLDER_FONT_MAX = 32; // Typst's size
  const FOLDER_FONT_MIN = 15;
  const FOLDER_CSS = `
${FOLDER_PAGE} { justify-content: center; padding: 0 12px; }
${FOLDER_NAME} {
  width: auto;
  max-width: 100%;
  /* The front of the folder shape, below the tab: Typst's SVG is 157 px high,
     at the bottom of the card, and its front starts at y = 76. */
  height: 81px;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  line-height: 1.1;
  opacity: 0.35;
}
${FOLDER_NAME}[${ATTR}-wrap] { white-space: normal; overflow-wrap: anywhere; }
`;
  {
    const style = document.createElement("style");
    style.id = `${ATTR}-folders-css`;
    style.textContent = FOLDER_CSS;
    document.head.appendChild(style);
  }

  // View → Folder names and colors (on the dashboard; on by default): turns off
  // both the fitted names and the colours (styles, sizes and the right-click
  // menu); the colours chosen stay saved. Remembered in localStorage.
  const FOLDER_EXTRAS_KEY = "typstext:folder-extras";
  let folderExtras = true;
  try {
    folderExtras = localStorage.getItem(FOLDER_EXTRAS_KEY) !== "0";
  } catch {
    // storage unavailable: stays on
  }

  function setFolderExtras(value) {
    folderExtras = value;
    try {
      localStorage.setItem(FOLDER_EXTRAS_KEY, value ? "1" : "0");
    } catch {
      // lasts until the page is reloaded
    }
    applyFolderExtras();
  }

  function applyFolderExtras() {
    for (const id of [`${ATTR}-folders-css`, `${ATTR}-folder-colors-css`]) {
      const style = document.getElementById(id);
      if (style) style.disabled = !folderExtras;
    }
    if (folderExtras) return fitFolderNames();
    for (const span of document.querySelectorAll(`[${ATTR}-fit]`)) {
      span.style.fontSize = "";
      span.removeAttribute(`${ATTR}-fit`);
      span.removeAttribute(`${ATTR}-wrap`);
    }
  }

  let folderCanvas = null;

  /** Sets each folder name's font size so the whole name fits on its card. */
  function fitFolderNames() {
    if (!folderExtras) return;
    for (const span of document.querySelectorAll(FOLDER_NAME)) {
      const page = span.parentElement;
      const cs = getComputedStyle(page);
      const room = page.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (room <= 0) continue; // not laid out yet: next time
      const key = `${span.textContent}\n${room}`;
      if (span.getAttribute(`${ATTR}-fit`) === key) continue;
      const font = getComputedStyle(span);
      folderCanvas ??= document.createElement("canvas").getContext("2d");
      folderCanvas.font = `${font.fontWeight} ${FOLDER_FONT_MAX}px ${font.fontFamily}`;
      const width = folderCanvas.measureText(span.textContent).width || 1;
      let size = Math.min(FOLDER_FONT_MAX, Math.floor(((FOLDER_FONT_MAX * room) / width) * 0.98));
      const wrap = size < FOLDER_FONT_MIN;
      if (wrap) size = FOLDER_FONT_MIN;
      span.style.fontSize = `${size}px`;
      span.toggleAttribute(`${ATTR}-wrap`, wrap);
      span.setAttribute(`${ATTR}-fit`, key);
    }
  }
  // Measured with the app's font: measure again once it has loaded.
  document.fonts?.ready.then(() => {
    for (const span of document.querySelectorAll(`[${ATTR}-fit]`)) span.removeAttribute(`${ATTR}-fit`);
    fitFolderNames();
  });
  addEventListener("resize", () => fitFolderNames());

  // --- Folder colours ------------------------------------------------------------
  // Right-click a folder (grid card or list row) to give it one of 12 colours.
  // In the grid the colour tints the folder shape; in the list, its icon. They
  // are kept by the extension in chrome.storage.sync (see bridge.js), keyed by
  // Typst's folder id, so they follow the Chrome profile to other computers.
  // Shift+right-click keeps the browser's menu.

  const FOLDER_PALETTE = [
    { id: "red", label: "Red", color: "#e5484d" },
    { id: "orange", label: "Orange", color: "#f76b15" },
    { id: "amber", label: "Amber", color: "#f5a524" },
    { id: "yellow", label: "Yellow", color: "#d9c22e" },
    { id: "lime", label: "Lime", color: "#8bc34a" },
    { id: "green", label: "Green", color: "#30a46c" },
    { id: "teal", label: "Teal", color: "#12a594" },
    { id: "cyan", label: "Cyan", color: "#0ea5c6" },
    { id: "blue", label: "Blue", color: "#3e63dd" },
    { id: "indigo", label: "Indigo", color: "#6e56cf" },
    { id: "purple", label: "Purple", color: "#ab4aba" },
    { id: "pink", label: "Pink", color: "#d6409f" },
  ];
  const FOLDER_CARD = '[class*="_folder_"][data-navigates-to]';
  const FOLDER_ROW = 'tr[class*="_folderRow_"][data-navigates-to]';
  const FOLDER_COLOR_ATTR = `${ATTR}-color`;
  const FOLDER_DEFS_ID = `${ATTR}-folder-defs`;

  // Every folder's shape is filled with url(#gradient), and every card has an
  // element with that id: they all paint with the first card's gradient. So a
  // coloured folder points at a gradient of ours instead, one per colour, with
  // Typst's geometry and its two stops tinted.
  const FOLDER_COLOR_CSS = FOLDER_PALETTE.map(
    (p) => `
:is(${FOLDER_CARD}, ${FOLDER_ROW})[${FOLDER_COLOR_ATTR}="${p.id}"] { --${ATTR}-folder: ${p.color}; }
${FOLDER_CARD}[${FOLDER_COLOR_ATTR}="${p.id}"] [class*="_folderShape_"] { fill: url(#${FOLDER_DEFS_ID}-${p.id}); }`,
  ).join("");
  {
    const style = document.createElement("style");
    style.id = `${ATTR}-folder-colors-css`;
    style.textContent = `${FOLDER_COLOR_CSS}
${FOLDER_CARD}[${FOLDER_COLOR_ATTR}] [class*="_folderShape_"] { stroke: color-mix(in srgb, var(--${ATTR}-folder) 18%, var(--border-modal)); }
${FOLDER_CARD}[${FOLDER_COLOR_ATTR}] [class*="_label_"] svg { color: var(--${ATTR}-folder); }
${FOLDER_CARD}[${FOLDER_COLOR_ATTR}] [class*="_label_"] svg path { fill: color-mix(in srgb, var(--${ATTR}-folder) 35%, transparent); }
${FOLDER_ROW}[${FOLDER_COLOR_ATTR}] > td:first-child > svg { color: var(--${ATTR}-folder); }
${FOLDER_ROW}[${FOLDER_COLOR_ATTR}] > td:first-child > svg path { fill: color-mix(in srgb, var(--${ATTR}-folder) 35%, transparent); }
.${ATTR}-swatches { display: grid; grid-template-columns: repeat(6, 20px); gap: 8px; padding: 6px 12px 8px 24px; }
.${ATTR}-swatch {
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--${ATTR}-swatch);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.15);
  cursor: pointer;
  outline: none;
}
.${ATTR}-swatch:hover { transform: scale(1.12); }
.${ATTR}-swatch[aria-checked="true"], .${ATTR}-swatch:focus-visible {
  box-shadow: 0 0 0 2px var(--layer-1, #fff), 0 0 0 4px var(--${ATTR}-swatch);
}
`;
    document.head.appendChild(style);
  }

  function ensureFolderGradients() {
    if (document.getElementById(FOLDER_DEFS_ID) || !document.body) return;
    const stops = (c) =>
      // Like Typst's: from --border-input (bottom right) fading into
      // --border-modal (top left), only the bright end clearly tinted.
      `<stop offset="0" style="stop-color: color-mix(in srgb, ${c} 50%, var(--border-input))"/>` +
      `<stop offset="1" style="stop-color: color-mix(in srgb, ${c} 6%, var(--border-modal))"/>`;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = FOLDER_DEFS_ID;
    svg.setAttribute(ATTR, "folder-defs");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.position = "absolute";
    svg.innerHTML = `<defs>${FOLDER_PALETTE.map(
      (p) =>
        `<linearGradient id="${FOLDER_DEFS_ID}-${p.id}" x1="160" y1="208" x2="-14.9256" y2="13.4178" gradientUnits="userSpaceOnUse">${stops(p.color)}</linearGradient>`,
    ).join("")}</defs>`;
    document.body.appendChild(svg);
  }

  let folderColors = {};
  const folderColorIds = new Set(FOLDER_PALETTE.map((p) => p.id));

  function applyFolderColors() {
    let any = false;
    for (const el of document.querySelectorAll(`${FOLDER_CARD}, ${FOLDER_ROW}, [${FOLDER_COLOR_ATTR}]`)) {
      const color = folderColors[el.getAttribute("data-navigates-to")];
      if (folderColorIds.has(color)) {
        any = true;
        if (el.getAttribute(FOLDER_COLOR_ATTR) !== color) el.setAttribute(FOLDER_COLOR_ATTR, color);
      } else if (el.hasAttribute(FOLDER_COLOR_ATTR)) el.removeAttribute(FOLDER_COLOR_ATTR);
    }
    if (any) ensureFolderGradients();
  }

  function setFolderColors(colors) {
    folderColors = colors && typeof colors === "object" ? colors : {};
    applyFolderColors();
  }

  callExtension("getFolderColors", {}, 10000).then(setFolderColors, () => {
    // extension updated or no storage: folders keep Typst's look
  });
  document.addEventListener("typstext:folder-colors", (ev) => {
    try {
      setFolderColors(JSON.parse(ev.detail));
    } catch {
      // malformed: ignore
    }
  });

  async function saveFolderColor(id, color) {
    const before = folderColors;
    setFolderColors({ ...folderColors, [id]: color ?? undefined });
    try {
      setFolderColors(await callExtension("setFolderColor", { id, color: color ?? null }, 10000));
    } catch (err) {
      setFolderColors(before);
      toast(`Could not save the folder color: ${err.message}`, "error", 6000);
    }
  }

  /** The row of colour swatches for the folder `id` (arrows move, Enter picks). */
  function folderSwatches(id) {
    const current = folderColors[id];
    const box = document.createElement("div");
    box.className = `${ATTR}-swatches`;
    box.setAttribute("role", "radiogroup");
    box.setAttribute("aria-label", "Folder color");
    const buttons = FOLDER_PALETTE.map((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `${ATTR}-swatch`;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(p.id === current));
      b.setAttribute("aria-label", p.label);
      b.title = p.label;
      b.style.setProperty(`--${ATTR}-swatch`, p.color);
      b.tabIndex = -1;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        closeContextMenus({ restoreFocus: false });
        saveFolderColor(id, p.id);
      });
      return b;
    });
    box.append(...buttons);
    box.addEventListener("keydown", (e) => {
      const i = buttons.indexOf(document.activeElement);
      if (i < 0) return;
      const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 };
      if (!(e.key in moves)) return;
      const next = i + moves[e.key];
      e.preventDefault();
      e.stopPropagation();
      if (next >= 0 && next < buttons.length) buttons[next].focus();
      else if (next >= buttons.length) {
        // Down from the last row: on to the menu's entries.
        const menu = ctxStack[0];
        menu.el.focus({ preventScroll: true });
        menu.setActive(menu.items.findIndex((x) => !x.disabled));
      }
    });
    // Focus the current colour (or the first) once the menu is on screen.
    requestAnimationFrame(() => (buttons.find((b) => b.getAttribute("aria-checked") === "true") ?? buttons[0]).focus());
    return box;
  }

  document.addEventListener("contextmenu", (e) => {
    if (!folderExtras || e.shiftKey || !(e.target instanceof Element)) return;
    const folder = e.target.closest(`${FOLDER_CARD}, ${FOLDER_ROW}`);
    const id = folder?.getAttribute("data-navigates-to");
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    const name = folder.querySelector("a[aria-label]")?.getAttribute("aria-label") ?? folder.querySelector("a")?.textContent.trim() ?? "";
    // From the keyboard (context menu key) there is no pointer position.
    let { clientX: x, clientY: y } = e;
    if (!x && !y) {
      const r = folder.getBoundingClientRect();
      x = r.left + 12;
      y = r.top + 12;
    }
    openContextMenu(
      x,
      y,
      [
        { heading: name ? `Color of ${name}` : "Folder color" },
        { element: () => folderSwatches(id) },
        { separator: true },
        { label: "No color", checked: !folderColorIds.has(folderColors[id]), run: () => saveFolderColor(id, null) },
      ],
      { label: "Folder color" },
    );
  });

  applyFolderExtras();
  applyFolderColors();
  refreshPublishedPackages();
  if (loadCompact()) applyCompact(true, false);

  let scheduled = false;
  new MutationObserver((records) => {
    if (scheduled) return;
    // Ignore the constant churn inside the editor itself.
    if (records.every((r) => r.target.closest?.(".cm-editor"))) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      injectEditMenu();
      injectFileMenu();
      injectViewMenu();
      if (extrasSubmenu && !extrasSubmenu.parentLi.isConnected) closeExtrasSubmenu(); // its menu closed
      if (compact) patchSplitters(); // panes that were just created
      injectFilesButtons();
      fitFolderNames();
      applyFolderColors();
      fitOpenMenus();
    });
  }).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-expanded"],
  });
})();
