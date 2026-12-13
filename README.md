# Typst Web Extras

Chrome extension (Manifest V3) that adds features to the Typst web editor (<https://typst.app>). Unofficial: not affiliated with Typst GmbH.

- Chrome Web Store: <https://chromewebstore.google.com/detail/typst-web-extras/flcibicnbaemmpdfhchapndjejkbmfee>
- Privacy policy: <https://manuelllorens.github.io/typst-web-extras/privacy/> ([`PRIVACY.md`](PRIVACY.md))
- Issues and support: <https://github.com/ManuelLlorens/typst-web-extras/issues>
- Changes by version: [`CHANGELOG.md`](CHANGELOG.md)

> **Vibe coded.** This extension was written with an AI coding assistant (Claude Code), directed, reviewed and tested by its author. Report anything that does not work as an issue.

Everything runs in your browser: no analytics, no ads, no servers of its own. Options added by the extension carry a small blue dot so you can tell them apart from Typst's.

## Features

### Edit menu

- **Edit → Format** (`Shift-Alt-F`): formats the code with [typstyle](https://github.com/typstyle-rs/typstyle) (WebAssembly, runs locally; the code is never sent anywhere).
  - No selection: formats the whole document. With a selection: formats only the selection (typstyle may widen it to the whole syntax nodes that contain it).
  - When formatting the whole document it also sorts imports: project files first (`"template.typ"`), then your own packages (`@local`), then Typst Universe packages (`@preview`). The original order is kept within each group.
    - Only runs of consecutive `#import "…"` lines are sorted. A blank line, a comment or any other line ends the run, so groups you already have are kept.
    - Module imports (`#import cetz.draw: line`) are not moved, because they may depend on an earlier import. Raw blocks (```` ``` ````) are left alone.
  - Only `.typ` files. If there are syntax errors nothing changes and a notice is shown. Undo with `Ctrl-Z`.
- **Edit → Check package updates…**: checks the package imports of the document for newer versions.
  - `@preview/…`: compared with the [Typst Universe](https://typst.app/universe) index (`packages.typst.org/preview/index.json`, downloaded by the typst.app page itself, as the app does, and cached for 10 minutes; the extension has no access to that host).
  - `@local/…` (your own packages stored on typst.app): compared with the list the editor's autocompletion uses, `api.typst.app/v1/package/local/index.json?context=<project id>`, requested from the page with your session.
  - The report shows the document's version, the latest one (with its release date and the minimum Typst version it needs), a changelog link and a checkbox for each outdated package. It follows Format's order: `@local` first, then `@preview`.
  - Changelog link: for `@preview`, the `CHANGELOG.md` (or `CHANGES.md`…) published with the package in `typst/packages` or, failing that, in the author's GitHub repository; otherwise the repository or the Typst Universe page. For `@local`, clicking it downloads the package and opens its `CHANGELOG.md` in a new tab (if the package has one).
  - **Update selected** changes the version in every import of those packages, commented ones included. Undo with `Ctrl-Z`.
  - Only package names go over the network, never the document.
- **Edit → Next problem / Previous problem** (`F8` / `Shift-F8`): goes to the next or previous error or warning, in any file of the project (it switches files when needed), selects it and shows its message ("Error 2 of 5: …"). Misspellings are not included. It wraps around at the ends.
- **Package versions** (links in the report):
  - **Compare** (outdated packages): the differences between the files of the document's version and the latest one.
  - **All versions**: every published version with its date and the Typst version it requires. From there you can:
    - compare any two versions, or each with the previous one (**Changes**): added, removed and modified files; line diff with 3 lines of context; binary files and line-ending-only changes are flagged without a diff;
    - **Use**: switch the document's imports to that version (also an older one; undo with `Ctrl-Z`);
    - **Download ZIP**: download its files as a `.zip` (which can be uploaded again with Upload ZIP);
    - **Load into project…** (`@local` only): upload its files to the root of the open project, with the safety copy you choose. Useful to take the project a package is published from back to an earlier version.
  - Files are downloaded from the page: `packages.typst.org/preview/<name>-<version>.tar.gz` and, for `@local`, `api.typst.app/v1/package/local/<name>-<version>.tar.gz` with your session. The last 8 opened versions are kept in memory.
  - Only published versions exist: one that was deleted or never published does not show.

### File menu and Files panel

- **File → Package versions…** (below "Package project" or, if missing, "Backup project"): opens the same version list from the package's own project. In projects not published as an `@local` package it is greyed out, with a note explaining why.
  - Typst knows what was published from each project (the project's `packages` field in its GraphQL API, `api.typst.app/v1/graphql`). The extension asks when the project opens and every time the File menu opens, so the entry shows right after publishing.
  - **Compare** accepts *Current project* as one side. By default it compares the latest published version with the current project, i.e. what changed since the last publish. The project is read with File → Backup project, in memory.
  - For each version: **Changes** (against the previous one), **Compare with project**, **Download ZIP** and **Restore…**, which uploads that version's files to the project with the safety copy you choose. Files that are not in the version are not deleted. Files excluded when publishing (`exclude` in `typst.toml`) show as "only in project" when comparing.
- **Files → Upload folder / Upload ZIP** (two icons next to "Upload a new file"; also **File → Upload folder to root… / Upload ZIP to root…**): upload a folder or a `.zip` **to the project root**, recreating subfolders and **overwriting** files that already exist. Use them to restore a backup (File → Backup) into a project or to start a new one from it.
  - Folder: its contents are uploaded, not the folder itself (unlike Typst's "Pick a folder", which puts it in a subfolder).
  - ZIP: decompressed in the browser. If everything is inside a single folder, that folder is dropped.
  - `__MACOSX/`, `.git/`, `.DS_Store`, `Thumbs.db` and `desktop.ini` are skipped.
  - The files are loaded into Typst's own upload dialog, where you review the list and confirm with "Upload". Typst creates the folders, overwrites and applies its own format and size limits.
  - Project files that are not in the folder or ZIP are not deleted.
  - **Safety copy before overwriting.** Before opening the dialog the extension reads the whole current project (it runs File → Backup project and keeps the ZIP in memory, without downloading it). If any file will be overwritten, it asks what to do (remembered in typst.app's `localStorage`, key `typstext:upload-safety`):
    - *Copy the current project to an old_ subfolder* (default): adds a copy of the whole project in `old_YYYY-MM-DD_HHMM/` to the upload. Earlier `old_*` folders are not copied again.
    - *Keep each overwritten file as old_<name>*: adds the current version of each overwritten file next to it with an `old_` prefix (`old2_`, `old3_`… if it already exists).
    - *Download a backup of the project*: downloads the current project's ZIP before opening the upload dialog.
    - *Do nothing*: overwrites without a copy.
  - If the current project cannot be read, nothing is uploaded. Password-protected ZIP files and ZIP64 (over 4 GB) are not supported.

### Editor context menu

- **Right-click in a `.typ` file** (View → Editor context menu, on by default, remembered as `typstext:context-menu`): a menu that looks like Typst's own, with options that depend on what is under the pointer. A light scanner tells markup, code and math apart, as well as strings, comments and raw text, because the app exposes no syntax tree.
  - **Math**: switch between block and inline equation, wrap the selection or the word in `frac`, `sqrt`, `vec`, `abs`, `norm` or `lr((…))`, add an `<eq:…>` label and copy as LaTeX (approximate: common functions and symbols).
  - **Text**: bold, italic and underline (with Typst's toolbar buttons when they are there), `#highlight`, `#text()[…]`, headings 1–4 or normal text, lists and turn into `$…$`.
  - **Package import** (on `"@preview/…:x.y.z"`): Package versions… and Check package updates….
  - **Go to definition** (on a name in code or math): shows where it is defined in a dialog, so you keep your place. For your own code, the lines around the definition, coloured like the editor (`core.highlight`), with an **Open file** button; for a package, its file (looked up in the packages the document imports), coloured from typstyle's syntax tree with the rules of Typst's own highlighter; for the standard library, its page of Typst's documentation, with a link to open it in a new tab. The answer comes from Typst's compiler (`definition`), not from a guess.
  - **Always**: cut, copy and paste, format (selection or document), show in preview and, if the toolbar offers it, Add comment.
  - A right-click outside the selection moves the cursor there. Shift+right-click keeps the browser's menu.

### View menu

- **View → Compact layout** (next to "Wrap lines"): removes margins and paddings to gain room. Narrows the side rail (64 → 40 px) and hides the logo; shrinks the header, the editor and preview toolbars, panel titles, the panel dividers (12 → 6 px), the right margin and the padding around preview pages. Scrollbars become 6 px wide, without arrows, and stay invisible until used. Remembered in typst.app's `localStorage` (`typstext:compact`). Also on the projects dashboard, where user and team avatars shrink to 28 px to fit the 40 px rail.
- **View → Zen mode** (`Shift-Alt-Z`, only with a project open): leaves only the editor and the preview (if Typst's settings show it) and goes full screen, hiding the header with the menus, the side rail, the side panel and the toolbars. Independent of Compact layout.
  - Exit with **Esc** or with the "Exit zen mode" bar that drops down when the pointer reaches the top edge. `Shift-Alt-Z` toggles it.
  - CSS only (an attribute on `<html>`) plus the Fullscreen API. Not remembered across reloads, because full screen needs a click or a key press; it also ends when you leave the project.
- **View → Editor extras ›** (submenu below "Cursor size", only with a project open): six additions to the editor, each with its own check, remembered in typst.app's `localStorage` (`typstext:editor-extras`). The menu stays open while you tick them.
  - **Typewriter scrolling:** keeps the line you are typing on centred. Acts on typing, deleting, undoing and moving the cursor with the keyboard; not on clicks, so the clicked line does not jump.
  - **Focus mode:** dims everything but the cursor's paragraph (the lines between two blank lines).
  - **Highlight word under cursor:** highlights the other occurrences of the word the cursor is in, without selecting it. Whole words only, in the visible part.
  - **Show trailing spaces:** marks spaces and tabs at the end of lines, also on lines with only spaces, except right behind the cursor while you type them.
  - **Indent guides:** a thin line at each indentation level; it continues across blank lines and wrapped long lines. The level is inferred from the smallest indentation in the document (2 by default).
  - **Rainbow brackets:** colours `()`, `[]` and `{}` by nesting level (three colours, different in light and dark themes). Skips comments, strings closed on the same line, raw text and escaped characters. It is an approximation, not Typst's parser.
  - These are CodeMirror 6 extensions added to the app's editor with `StateEffect.appendConfig`. The classes are taken from the editor itself, because a separate copy of CodeMirror would not be recognised. With every check off nothing is added.
- **View → Floating outline** (below "Settings panel", off by default): the document's headings float over it, as in Google Docs, without taking room at the side. Folded, it is a column of dashes, one per heading, indented by level; the current section's is blue. Hovering unfolds the list; a click takes the preview to that heading and the editor's cursor to its line, like Typst's Outline panel. Remembered as `typstext:floating-outline`.
  - It sits at the top left of the preview, or at the top right of the editor if the preview is hidden, and stays in place in zen mode.
  - Headings come from the compiler (`compiler.core.onOutline`, the same source as the Outline panel), so they include those of included files and update on recompile.
  - A click jumps straight to the heading, without the app's smooth scroll.
  - Limitation: if the heading is in another file, the preview jumps but the editor does not switch files.
- **View → Preview click skips template code** (off by default): stops a click in the preview from taking you into a template's or package's code. Clicking something a template or package generated (a cover, an "Exercise 1" label…) jumps to the nearest text of the file open in the editor instead. **Shift+click** (or any other modifier) keeps Typst's usual jump. Remembered as `typstext:smart-jump`.
  - The extension asks the compiler the same question the app does (`jumpFromClick`) and, if the answer is not the open file, tries points in growing rings around the click (every 6 pt, up to 120 pt) and hands the app the first answer in that file. If none is found, the original jump stands.
- **View → Show cursor paragraph in preview** (off by default): a soft blue bar at the left edge of the preview marks the paragraph the editor's cursor is in. Not shown on blank lines, code-only blocks, the HTML preview or text generated by a template. Remembered as `typstext:cursor-paragraph`.
- **View → Double-click shows it in preview** (off by default): double-clicking in the editor, besides selecting the word, takes the preview there with a flash, like the editor toolbar's "Scroll preview to cursor position" button. Remembered as `typstext:dblclick-preview`.
- **View → Smooth page loading in preview** (on by default): the preview starts drawing pages about one screen before they scroll into view, so they do not flicker in. While a page is being rendered it shows a loading placeholder instead of the previous page Typst leaves on the reused canvas. Remembered as `typstext:smooth-preview`.
- **View → Pause preview** (only with a project open): stops compiling while you edit. The compiler still receives every edit, but it has no main file (`core.setMain(null)`), so nothing is compiled and the preview keeps its last pages. A bar over the preview says so, with a **Resume** button; resuming compiles once with the current text, reusing what was already compiled. While paused, "Scroll preview to cursor position" goes to the heading of the section the cursor is in (from the last compilation's outline), since the compiler cannot answer. Not remembered across reloads.
- **Cancel a long compilation:** when the compiler has been busy for more than 3 seconds, a box over the preview shows "Compiling… N s" with **Cancel**. Typst cannot stop a compilation, so Cancel restarts the compiler (`compiler.restartCore()`, new workers, about 1.5 s) and leaves the preview paused, so it does not start again on the same text.
- **View → Battery saver** (also in the preview's resolution menu, which offers **Off**, **On** and **When on battery**): while on,
  - the preview is drawn at the Battery saver's own resolution (Speed unless you choose another);
  - edits are compiled once you stop typing for a second, not on every keystroke (measured on a 150-page document: 79 ms of compiler work for 8 keystrokes instead of 197 ms);
  - nothing is compiled while the page is hidden (minimised window or background tab);
  - page pre-loading, the cursor paragraph mark, word highlight and rainbow brackets are off and greyed out in the menus; your own settings for them come back when it turns off.
  - **When on battery** follows the Battery Status API (`navigator.getBattery()`, no permission; the state is read in the page and never sent anywhere) and turns it on and off as you unplug and plug in the computer. Remembered as `typstext:battery-saver` and `typstext:battery-quality`.
- **More reliable "Scroll on type"** (no option, always on): Typst's own option only scrolls the preview when the last insertion ends exactly at the cursor it has recorded, so it misses deletions, replaced selections, accepted completions, auto-closed brackets and dead-key accents. If you edited since the previous compile, the extension asks the same question with the visible editor's cursor and scrolls with the app's own methods. In any other case Typst's logic runs unchanged.

### Preview toolbar

- **Resolution** (a button right of "Show preview in popup"): **Quality** (Typst's own, the default), **Balanced**, **Speed** or **Draft** draw the preview at 100, 85, 65 or 50 % of the screen's pixel ratio. Lower levels make blurrier pages that are cheaper to draw (measured at 1.75×, 1× and 0.5×: 30, 12 and 7 ms a page); the compilation itself does not change. The same menu holds Battery saver (Off, On, When on battery, and its resolution) and Pause preview. Remembered as `typstext:preview-quality`.
  - The app draws each page at zoom × `devicePixelRatio`, read from the preview controller's `window`; the extension gives the controller a `window` whose `devicePixelRatio` is scaled.

### Improve panel

- **Ignore warnings in packages** (under Typst's "Show warnings in packages", only when there are any): takes package warnings out of the diagnostics the app stores, so they leave the panel, its counts and the badge on its sidebar button. Errors are never hidden. Typst's own check disappears while they are ignored (it has nothing to show) and this one takes its place. For all projects, remembered as `typstext:ignore-package-warnings`.

### Projects dashboard

- **View → Folder names and colors** (on by default, only on the dashboard): turns the two folder improvements below on or off. When off, folders look like Typst's again and right-click shows no color menu; chosen colors are kept. Remembered as `typstext:folder-extras`.
- **Whole folder names:** Typst writes the name at 32 px in the bottom left, on one line, and cuts it off on the right. The card is still Typst's, but the name is centred on the front of the folder, a bit fainter, and shrunk just enough to fit whole. If it does not fit on one line even at 15 px, it wraps.
- **Folder colors** (right-click a folder, in the grid or the list): a menu that looks like Typst's offers 12 colors or "No color". In the grid the color tints the folder shape (keeping its gradient) and its label icon; in the list, the row's icon. Colors are stored in `chrome.storage.sync` by Typst folder ID, so they follow your Chrome profile to other computers and update live in open tabs. Shift+right-click keeps the browser's menu.

### Small fixes

- With a dark theme, the title bar of Typst installed as an app and the side and menu bars no longer flash white while loading.
- Long menus fit on small screens: they scroll and their first and last options are fully visible.

## Installation (developer mode)

1. `npm install` (downloads typstyle and copies it to `vendor/typstyle/`).
2. In Chrome, open `chrome://extensions`, turn on **Developer mode** and click **Load unpacked**. Select this folder.
3. Reload any typst.app tabs that were already open.

To update typstyle: `npm update` (the `postinstall` step copies the files again) and reload the extension.
To build the distribution ZIP: `npm run zip`. It copies the publishable files to `dist/build/` (load that folder to test the exact package) and creates `dist/typst-web-extras-<version>.zip` with its SHA-256.

Chrome Web Store release: see [`docs/release.md`](docs/release.md), [`docs/store-listing.en.md`](docs/store-listing.en.md) and [`PRIVACY.md`](PRIVACY.md). Icons and promotional images are rendered from `store/` with `node scripts/render.mjs`; store screenshots are laid out by `store/screenshots/source/compose.mjs`.

## Architecture

| File | Context | Role |
|---|---|---|
| `src/main/typst-ui.js` | Page (`world: MAIN`) | Injects the menu entries, context menus and styles, reaches CodeMirror 6's `EditorView` (`.cm-content`.cmView.view) and applies changes as transactions (undo and collaboration aware). |
| `src/content/theme-color.js` | Isolated content script | Keeps the app's title bar and bars dark while a dark-themed page loads. |
| `src/content/bridge.js` | Isolated content script | Bridges the page and the service worker with DOM events `typstext:request` / `typstext:response`, allowing only listed operations. Reads and writes folder colors in `chrome.storage.sync` and pushes changes to the page. |
| `src/background.js` | Service worker (module) | Loads typstyle (WASM) on demand and formats text. Looks for package changelogs (`host_permissions`: `raw.githubusercontent.com`). |
| `vendor/typstyle/` | — | `@typstyle/typstyle-wasm-bundler` build (Apache-2.0). |

### Adding options to the Edit menu

Add an object to `EDIT_MENU_ACTIONS` in `src/main/typst-ui.js`:

```js
{
  id: "my-action",
  label: "My action",
  keybind: "Shift-Alt-X",                     // text shown in the menu (optional)
  shortcut: (e) => e.shiftKey && e.altKey && e.code === "KeyX", // shortcut (optional)
  enabled: () => true,                        // optional
  run: async () => { const view = getEditorView(); /* ... */ },
}
```

If the action needs the extension (WASM, `chrome.storage`, etc.), add a handler to `handlers` in `src/background.js` and its name to `ALLOWED_OPS` in `src/content/bridge.js`, then call it from the page with `callExtension("op", args)`.

### Dependence on Typst's UI

typst.app uses hashed CSS class names (`_contextMenu_19d89_11`…), so the extension matches them by prefix (`[class*="_contextMenu_"]`) and copies the classes of an existing menu entry. If Typst changes its UI, the places to check are `menuBarButton`, `openMenuList` and `currentFileName`.

## License and credits

typstyle is distributed under the Apache-2.0 license. Typst is a trademark of Typst GmbH; this project is not affiliated with it.
