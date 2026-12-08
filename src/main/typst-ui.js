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
