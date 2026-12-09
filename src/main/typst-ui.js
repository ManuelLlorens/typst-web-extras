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
    else p.reject(new Error(res.error || "Error desconocido"));
  });

  function callExtension(op, args, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const id = `${Date.now()}-${++seq}`;
      pending.set(id, { resolve, reject });
      document.dispatchEvent(
        new CustomEvent("typstext:request", { detail: JSON.stringify({ id, op, args }) }),
      );
      setTimeout(() => {
        if (pending.delete(id)) reject(new Error("La extensión no responde (¿recargar la página?)"));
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
  // Actions
  // ---------------------------------------------------------------------------
  let formatting = false;

  async function formatAction() {
    if (formatting) return;
    const view = getEditorView();
    if (!view) return toast("No hay ningún documento abierto en el editor.", "error");
    if (view.state.readOnly) return toast("El documento es de solo lectura.", "error");
    if (!isTypstFile()) return toast(`Solo se pueden formatear archivos .typ (${currentFileName()}).`, "error");

    const doc = view.state.doc;
    const text = doc.toString();
    const { from, to } = view.state.selection.main;
    const hasSelection = from < to;

    formatting = true;
    const busy = toast("Formateando…", "info", 0);
    try {
      const res = await callExtension("format", { text, from, to });
      if (view.state.doc !== doc) {
        throw new Error("el documento ha cambiado mientras se formateaba; vuelve a intentarlo.");
      }
      const changed = replaceRange(view, res.start, res.end, res.text, { select: hasSelection });
      toast(
        !changed
          ? "El código ya estaba formateado."
          : hasSelection
            ? "Selección formateada."
            : "Documento formateado.",
        "success",
      );
    } catch (err) {
      toast(`No se pudo formatear: ${err.message}`, "error", 6000);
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
    if (!projectId) throw new Error("no se ha podido identificar el proyecto");
    const res = await fetch(`${LOCAL_API}/index.json?context=${encodeURIComponent(projectId)}`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error(`no se pudo leer la lista de paquetes propios (HTTP ${res.status})`);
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

  /** Reads the files of a .tar.gz whose path matches `wanted`. */
  async function readFromTarGz(response, wanted) {
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    const dec = new TextDecoder();
    const str = (a, b) => dec.decode(buf.subarray(a, b)).replace(/\0.*$/s, "");
    const files = [];
    let longName = null;
    for (let off = 0; off + 512 <= buf.length; ) {
      if (buf[off] === 0) break; // end-of-archive marker
      const size = parseInt(str(off + 124, off + 136).trim() || "0", 8);
      const type = String.fromCharCode(buf[off + 156] || 48);
      const prefix = str(off + 345, off + 500);
      let name = longName ?? (prefix ? `${prefix}/` : "") + str(off, off + 100);
      longName = null;
      const data = off + 512;
      if (type === "L") longName = str(data, data + size); // GNU long name for the next entry
      else if ((type === "0" || type === "\0") && wanted.test(name)) {
        files.push({ name, text: dec.decode(buf.subarray(data, data + size)) });
      }
      off = data + Math.ceil(size / 512) * 512;
    }
    return files;
  }

  const CHANGELOG_FILE_RE = /(^|\/)(changelog|changes|history)(\.(md|txt|typ))?$/i;

  /** Opens the changelog contained in a @local package archive in a new tab. */
  async function openLocalChangelog(row) {
    const win = window.open("about:blank", "_blank"); // opened now so it is not blocked as a pop-up
    try {
      const url = `${LOCAL_API}/${row.name}-${row.latest}.tar.gz?context=${encodeURIComponent(row.projectId)}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const files = await readFromTarGz(res, CHANGELOG_FILE_RE);
      files.sort((a, b) => a.name.split("/").length - b.name.split("/").length);
      if (!files.length) {
        win?.close();
        return toast(`${row.name} ${row.latest} no incluye ningún archivo CHANGELOG.`, "info", 5000);
      }
      const blob = new Blob([files[0].text], { type: "text/plain;charset=utf-8" });
      if (win) win.location.href = URL.createObjectURL(blob);
    } catch (err) {
      win?.close();
      toast(`No se pudo leer el paquete: ${err.message}`, "error", 6000);
    }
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

  function showPackageReport(view, rows) {
    document.querySelector(`[${ATTR}="packages-dialog"]`)?.remove();
    const dark = isDarkUi();
    const c = dark
      ? { bg: "#24242c", fg: "#e8e8ee", muted: "#9a9aa8", line: "#3a3a46", head: "#2d2d37", accent: "#5aa0ff", ok: "#5cc98a", warn: "#e0a84a" }
      : { bg: "#ffffff", fg: "#1d1d24", muted: "#6b6b78", line: "#e3e3ea", head: "#f5f5f8", accent: "#1d63d8", ok: "#1f8a50", warn: "#b0700c" };

    const cell = { padding: "8px 10px", borderBottom: `1px solid ${c.line}`, textAlign: "left", verticalAlign: "top" };
    const link = (href, text) =>
      h("a", { href, target: "_blank", rel: "noopener noreferrer", style: { color: c.accent } }, text);

    const checkboxes = [];
    const bodyRows = rows.map((r) => {
      let check;
      if (r.outdated) {
        check = h("input", { type: "checkbox", checked: true, title: `Actualizar ${r.name}` });
        check.addEventListener("change", refresh);
        checkboxes.push({ check, row: r });
      } else if (r.found) {
        check = h("span", { title: "Al día", style: { color: c.ok, fontWeight: "bold" } }, "✓");
      } else {
        check = h("span", { title: r.error ? "Error" : "No encontrado", style: { color: c.warn } }, "?");
      }

      const latest = r.error
        ? h("span", { style: { color: c.warn } }, `No se pudo comprobar: ${r.error}`)
        : !r.found
        ? h("span", { style: { color: c.warn } }, r.namespace === "local" ? "No está entre tus paquetes" : "No está en Typst Universe")
        : r.outdated
          ? h(
              "span",
              {},
              h("strong", {}, r.latest),
              r.updatedAt && h("span", { style: { color: c.muted } }, ` · ${new Date(r.updatedAt * 1000).toLocaleDateString()}`),
              r.compiler && h("div", { style: { color: c.muted, fontSize: "12px" } }, `requiere Typst ≥ ${r.compiler}`),
            )
          : h("span", { style: { color: c.ok } }, "Al día");

      let changelog = "—";
      if (r.changelog?.kind === "archive") {
        changelog = link("#", "Changelog");
        changelog.title = "Busca el CHANGELOG dentro del paquete";
        changelog.addEventListener("click", (e) => {
          e.preventDefault();
          openLocalChangelog(r);
        });
      } else if (r.changelog) {
        changelog = link(r.changelog.url, { changelog: "Changelog", repository: "Repositorio", universe: "Typst Universe" }[r.changelog.kind]);
      } else if (r.found && r.universe) {
        changelog = link(r.universe, "Typst Universe");
      }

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
          r.found && !r.known && h("div", { style: { color: c.warn, fontSize: "12px" } }, "versión no publicada"),
        ),
        h("td", { style: cell }, latest),
        h("td", { style: cell }, changelog),
      );
    });

    const outdatedCount = checkboxes.length;
    const summary = outdatedCount
      ? `${outdatedCount} de ${rows.length} paquete${rows.length === 1 ? "" : "s"} con versión más reciente.`
      : rows.length === 1
        ? "El paquete está al día."
        : `Los ${rows.length} paquetes están al día.`;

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
    const updateBtn = btn("Actualizar seleccionados", true, () => {
      const chosen = checkboxes.filter((x) => x.check.checked).map((x) => x.row);
      if (!chosen.length) return;
      if (view.state.readOnly) return toast("El documento es de solo lectura.", "error");
      const n = applyPackageUpdates(view, chosen);
      close();
      toast(
        n
          ? `${chosen.length} paquete${chosen.length === 1 ? " actualizado" : "s actualizados"} (${n} importaci${n === 1 ? "ón" : "ones"}).`
          : "No se encontraron las importaciones (¿ha cambiado el documento?).",
        n ? "success" : "error",
      );
    });

    function refresh() {
      const n = checkboxes.filter((x) => x.check.checked).length;
      updateBtn.disabled = n === 0;
      updateBtn.style.opacity = n ? "1" : "0.5";
      updateBtn.style.cursor = n ? "pointer" : "default";
      updateBtn.textContent = n ? `Actualizar seleccionados (${n})` : "Actualizar seleccionados";
    }

    const toggleAll =
      outdatedCount > 1 &&
      h("input", {
        type: "checkbox",
        checked: true,
        title: "Marcar o desmarcar todos",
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
        "aria-label": "Actualizaciones de paquetes",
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
        h("div", { style: { fontSize: "17px", fontWeight: "600" } }, "Actualizaciones de paquetes"),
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
              th("Paquete"),
              th("Versión del documento"),
              th("Versión más reciente"),
              th("Cambios"),
            ),
          ),
          h("tbody", {}, bodyRows),
        ),
      ),
      h(
        "div",
        { style: { display: "flex", justifyContent: "flex-end", gap: "8px", padding: "14px 20px 16px" } },
        btn("Cerrar", false, close),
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

  let checkingPackages = false;

  async function checkPackagesAction() {
    if (checkingPackages) return;
    const view = getEditorView();
    if (!view) return toast("No hay ningún documento abierto en el editor.", "error");
    if (!isTypstFile()) return toast(`Solo se pueden revisar archivos .typ (${currentFileName()}).`, "error");

    const packages = findPackages(view.state.doc.toString());
    if (!packages.length) return toast("El documento no importa ningún paquete @preview ni @local.", "info");

    const checkers = {
      preview: (list) => callExtension("checkPackages", { packages: list }, 60000),
      local: checkLocalPackages,
    };

    checkingPackages = true;
    const busy = toast("Buscando actualizaciones de paquetes…", "info", 0);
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
      toast(`No se pudieron comprobar los paquetes: ${err.message}`, "error", 6000);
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
      label: "Check Package Updates…",
      enabled: () => isTypstFile(),
      run: checkPackagesAction,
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

  /** Small dot that tells the entries added by this extension apart from Typst's own. */
  function extensionMark() {
    const dot = document.createElement("span");
    dot.setAttribute(ATTR, "mark");
    dot.setAttribute("aria-hidden", "true");
    dot.title = "Añadido por Typst Web Extras";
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
    li.className = template.className;
    li.setAttribute(ATTR, action.id);
    li.setAttribute("role", "menuitem");
    li.setAttribute("tabindex", "-1");
    li.setAttribute("data-selected", "false");

    const disabled = action.enabled?.() === false;
    li.setAttribute("aria-disabled", String(disabled));
    if (disabled) li.style.opacity = "0.5";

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

  let scheduled = false;
  new MutationObserver((records) => {
    if (scheduled) return;
    // Ignore the constant churn inside the editor itself.
    if (records.every((r) => r.target.closest?.(".cm-editor"))) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      injectEditMenu();
    });
  }).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-expanded"],
  });
})();
