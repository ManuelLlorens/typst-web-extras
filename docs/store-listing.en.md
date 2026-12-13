# Chrome Web Store listing — Typst Web Extras 0.8.0 (English)

Copy-ready text for the developer dashboard (<https://chrome.google.com/webstore/devconsole>). Requirements checked on developer.chrome.com on 2026-12-09. Spanish version: [`store-listing.md`](store-listing.md).

> **Language.** English is the primary listing language. The extension UI is English only, like the Typst web app it extends. The summary below is the manifest `description` and cannot be edited in the dashboard.

## "Package" tab

- ZIP: `dist/typst-web-extras-0.8.0.zip` (`npm run zip`).
- Name, version, icons and summary come from `manifest.json` and cannot be edited in the dashboard.

## "Store listing" tab

**Language:** English.
**Category:** Developer Tools (alternative: Productivity / Workflow & Planning).

**Summary** (129/132 characters):

> Extras for the Typst web editor: typstyle formatting, package versions, context menu, folder colors, ZIP uploads, compact layout.

**Description:**

```text
Adds features to the Typst web editor (typst.app) that it was missing. Unofficial extension, not affiliated with Typst GmbH.

FORMAT CODE (Edit → Format, Shift+Alt+F)
• Formats the whole document or the selection with typstyle, which runs in your browser.
• Sorts import blocks: project files first, then your own packages (@local), then Typst Universe packages (@preview).
• Undo with Ctrl+Z.

GO TO ERRORS (Edit → Next problem, F8; Previous problem, Shift+F8)
• Steps through the errors and warnings of every file in the project, opening the file when needed and showing the message.

CHECK PACKAGE UPDATES (Edit → Check package updates…)
• Checks the @preview packages and your own @local packages imported in the document.
• Report with the version in use, the latest version, its release date, the Typst version it requires and a link to its changelog.
• Tick the ones you want and update them all at once.
• Browse every published version: see what changed in the files between any two versions, switch the document to any version (also an older one) or download it as a ZIP. Your @local packages can also be loaded back into the project.
• In the project a @local package is published from, File → Package versions… compares the project with any published version (by default, what changed since the last publish) and restores any version.

COMPACT LAYOUT (View → Compact layout)
• Trims paddings and margins around the panels and between the preview pages to give the editor and the preview more room, with thin scrollbars that only show while you scroll. Toggle it on or off; it is remembered. Also available on the projects dashboard.

ZEN MODE (View → Zen mode, Shift+Alt+Z)
• Only the editor and the preview (if you have it shown), in full screen: no menus, side rail, panels or toolbars. Esc exits, and so does the bar that drops down when the pointer reaches the top edge.

EDITOR EXTRAS (View → Editor extras)
• Six options, each with its own check: typewriter scrolling (the line you write on stays centred), focus mode (dims all but the current paragraph), highlight the word under the cursor, show trailing spaces, indent guides and rainbow brackets.

FLICKER-FREE PREVIEW (View → Smooth page loading in preview, on by default)
• Pages are rendered just before they scroll into view, so they are ready when they reach the screen.
• While a page is being rendered you see a loading placeholder instead of another page of the document.

PREVIEW RESOLUTION, BATTERY SAVER AND PAUSE (button on the preview's toolbar; View menu)
• Typst compiles and draws on your own computer. Pick the preview's resolution: Quality, Balanced, Speed or Draft; the lower, the less work per page.
• Battery saver: lower resolution, compiles when you stop typing and not while the tab is hidden, and turns off the extension's costlier options. On, off, or by itself when the computer runs on battery.
• Pause preview: stop compiling while you write; Resume compiles once. A compilation that takes more than 3 seconds can be cancelled from the preview.

IMPROVE PANEL
• Ignore warnings in packages: the warnings that come from packages stop counting in the panel and its badge.

PREVIEW CLICKS SKIP TEMPLATE CODE (View → Preview click skips template code, off by default)
• Clicking something a template or package generated in the preview (a cover, an "Exercise 1" label…) jumps to the nearest text of the file open in the editor instead of the template's code. Shift+click keeps Typst's usual jump.

FLOATING OUTLINE (View → Floating outline)
• The document's headings float over it, as in Google Docs, without taking room at the side: a discreet column of dashes that unfolds when you hover it; a click takes the preview and the editor to that heading. Also in zen mode.

EDITOR AND PREVIEW IN STEP (View menu)
• Show cursor paragraph in preview (off by default): a soft bar at the edge of the preview marks the paragraph your cursor is in.
• Double-click shows it in preview (off by default): double-clicking a word in the editor presses Typst's own "Scroll preview to cursor position" button.
• Typst's "Scroll on type" also follows the preview when you delete, replace a selection, accept a completion or type accented letters.

UPLOAD FOLDERS AND ZIP FILES TO THE ROOT (Files panel and File menu)
• Uploads a folder or a .zip straight to the project root, recreating subfolders and overwriting files that already exist.
• Ideal for restoring a backup (File → Backup) or starting a new project from one.
• You review the file list in Typst's own upload dialog before confirming.
• Safety copy before overwriting (your choice, remembered): copy the current project to an old_ subfolder (default), keep each overwritten file as old_<name>, download a backup, or do nothing.

EDITOR CONTEXT MENU (right-click in a .typ file; View → Editor context menu)
• Options that depend on what is under the pointer, in the style of Typst's own menus.
• In math: switch between block and inline equation, wrap in frac, sqrt, vec, abs, norm or parentheses, add an <eq:…> label and copy as LaTeX (approximate).
• In text: bold, italic, underline, highlight, #text, headings 1–4, lists and turn into math.
• On a package import: see its versions or check for updates.
• On a name in code or math: Go to definition, in a dialog so you keep your place. Your own code is shown coloured around the definition, with a button to open the file; a package's code is looked up in the packages the document imports; a standard-library name shows its page of Typst's documentation.
• Always: cut, copy, paste, format and show in preview. Shift+right-click opens the browser's menu.

FOLDERS WITH WHOLE NAMES AND COLORS (project list; View → Folder names and colors)
• Each folder's name is centered on its card and shrunk just enough to show in full.
• Right-click a folder to give it one of 12 colors: it tints the folder in the grid and its icon in the list. Colors sync with your Chrome profile.

SMALL FIXES TO TYPST (always on)
• With a dark theme, the title bar of Typst installed as an app and the sidebar and menu bar no longer show white while loading.
• Long menus fit on small screens: they scroll and their first and last options are fully visible.

PRIVACY
• No analytics, no ads and no servers of its own. Your documents never leave the browser.
• Privacy policy: https://manuelllorens.github.io/typst-web-extras/privacy/

OPEN SOURCE AND VIBE CODED
• Source code, issues and support: https://github.com/ManuelLlorens/typst-web-extras
• This extension was vibe coded: written with an AI coding assistant (Claude Code), directed, reviewed and tested by its author.

Options added by the extension are marked with a small blue dot.
```

**Images**

| Asset | File | Status |
|---|---|---|
| Store icon 128×128 | `store/store-icon-128x128.png` (copy of `icons/icon128.png`; white cog on a gradient, 96×96 artwork with 16 px transparent padding; source `store/icon.svg`) | Ready (new in 0.5.1) |
| Screenshots 1280×800 (5, the maximum) | `store/screenshots/1-editor-context-menu.png`, `2-package-versions.png`, `3-view-menu.png`, `4-folder-colors.png`, `5-upload-zip-root.png` | Ready (0.7.0, English). The previous ones are in `store/screenshots/previous/`. |
| Small promo tile 440×280 (optional) | `store/promo-small-440x280.png` | Ready (no text, valid for every language; regenerated in 0.5.1 with the new icon) |
| Marquee 1400×560 (optional) | `store/promo-marquee-1400x560.png` | Ready (no text; regenerated in 0.5.1 with the new icon) |

0.7.0 screenshots, taken with the extension loaded from `dist/build/` on typst.app (dark theme) and laid out with a title by `store/screenshots/source/compose.mjs` (`node store/screenshots/source/compose.mjs <repo>`). Before capturing, the owner's name and avatar, the team logo and the real names of folders, project and @local package were replaced on screen (Alex Doe, Courses, Calculus worksheet, `@local/graphkit`…); nothing was changed in the account or the documents.

1. **Right-click in the editor**: the "Math" menu with "Wrap in ›" open on a selected formula and, beside it, the "Text" menu with "Heading ›".
2. **Package updates and versions**: every cetz version, the file changes from 0.5.2 to 0.5.3 and the update report.
3. **View menu**: all the extension's options (with the blue dot) and the Editor extras submenu.
4. **Folder names and colors**: colored folders with whole names, the color menu open and the list view.
5. **Upload a folder or a ZIP to the project root**: the earlier upload screenshot, without the header that showed the project name.

**Links**

- Homepage: `https://github.com/ManuelLlorens/typst-web-extras` (public repository).
- Support: `https://github.com/ManuelLlorens/typst-web-extras/issues`.
- Published listing: <https://chromewebstore.google.com/detail/typst-web-extras/flcibicnbaemmpdfhchapndjejkbmfee>.

## "Privacy practices" tab

**Single purpose:**

> Extend the Typst web editor (typst.app) with editing tools: format Typst code, check, compare and update the versions of imported and published packages, upload folders or ZIP files to the project root, offer a context menu that depends on the content (with go to definition), step through errors and warnings, folder colors, a more compact layout and a flicker-free preview, and keep a click in the preview from jumping into template or package code instead of the user's own text.

**Permission justification:**

| Permission | Justification |
|---|---|
| Host `https://typst.app/*` (content scripts) | Add the options to the Edit, File and View menus and the Files panel of the Typst editor, apply the changes to the open document, and read the user's own @local packages and project backup from typst.app with the user's existing session (only to compare, restore or make a safety copy in the browser). |
| Host `https://raw.githubusercontent.com/*` | Check whether an outdated package publishes a CHANGELOG file, so it can be linked in the report. |
| `storage` | Keep the color the user picks for each folder in the project list (internal folder ID → color) in `chrome.storage.sync`, so it persists and syncs with their Chrome profile. Nothing else is stored. |

**Remote code:** "No, I am not using remote code". typstyle ships inside the package as WebAssembly (`vendor/typstyle`); the CSP only allows `'self'` and `'wasm-unsafe-eval'`.

**Data usage:** do not tick any category of collected data. Document text, project files and uploaded files are processed only in the browser. Requests to packages.typst.org and raw.githubusercontent.com only contain public package names; requests to typst.app itself (the user's own @local packages, the list of packages published from the open project, the project backup) are made from the typst.app page with the user's session and their results stay in the browser. Folder colors (internal folder ID and color) are kept in `chrome.storage.sync`, which Chrome syncs with the user's profile. Nothing is sent to the developer or any other third party. Tick the three certifications (data is not sold to third parties, not used for purposes unrelated to the single purpose, not used to determine creditworthiness).

**Privacy policy URL:** `https://manuelllorens.github.io/typst-web-extras/privacy/` (`PRIVACY.md` published with GitHub Pages from `main`; see `_config.yml`).

## Reviewer instructions (notes field, if requested)

```text
The extension only runs on https://typst.app (a free Typst account is required; the extension has no account of its own).
1. Open or create a project on typst.app and type, for example:
   #import "@preview/cetz:0.3.4": canvas
   #import "utils.typ": *
2. Edit → Format (Shift+Alt+F): formats the code and moves the local import above the @preview one.
3. Edit → Check package updates…: shows that cetz has a newer version; the "Update selected" button changes the version in the document.
4. Files panel → icons next to "Upload a new file" (or File → Upload folder to root… / Upload ZIP to root…): pick a folder or a ZIP; a dialog asks for the safety copy (default: copy the current files to an old_ subfolder) and the files are loaded into Typst's upload dialog, with paths relative to the project root.
5. In the update report, "All versions" lists every published version of cetz; "Changes" shows what changed in the files between two versions.
6. View → Compact layout: toggles a layout with smaller paddings and thin scrollbars that only show while scrolling.
7. View → Preview click skips template code: with a template that adds a cover or labels, a click on them jumps to your own text in the open file; Shift+click jumps to the template's code.
8. View → Show cursor paragraph in preview: a soft blue bar at the left edge of the preview marks the paragraph where the editor cursor is; move the cursor to another paragraph and it follows.
9. View → Double-click shows it in preview: double-click a word in the editor; the preview scrolls to it and flashes, as with the editor toolbar's "Scroll preview to cursor position" button.
10. View → Smooth page loading in preview (on by default): in a document with several pages, pages are already drawn when they scroll into view; after a long jump (for example from the outline) a loading placeholder shows until the page is ready.
11. View → Zen mode (Shift+Alt+Z): with a project open, leaves only the editor and the preview, in full screen; Esc, or the bar that appears when the pointer reaches the top edge, goes back to the normal view.
12. View → Editor extras ›: turn on, for example, Indent guides and Rainbow brackets; indentation guides appear and brackets are coloured by nesting level.
13. View → Floating outline: in a document with headings, dashes appear at the top left of the preview; hovering them shows the headings and a click goes to each one.
14. Right-click in the editor on $x^2$: a "Math" menu appears; "Make block equation" turns it into $ x^2 $ and "Copy as LaTeX" copies x^{2}. On plain text a "Text" menu appears (Bold, Heading ›…). Shift+right-click opens the browser's menu.
15. In the project list (no project open), right-click a folder: pick a color; the folder is tinted in the grid and its icon in the list (View → List view). "No color" removes it. View → Folder names and colors turns these off.
16. Preview toolbar → resolution button (right of "Show preview in popup"): choose Draft; the pages look blurrier. Back to Quality, sharp again. In the same menu, Battery saver → On greys the levels out and shows "(battery)".
17. View → Pause preview: a "Preview paused" bar appears over the preview; edit the text and the preview does not change; Resume updates it.
18. In a document whose packages emit warnings, the Improve panel shows "Ignore warnings in packages"; ticking it removes them from the panel and from the badge on its button.
File → Package versions… is enabled only in a project published as a @local package (File → Package project); in other projects it is greyed out on purpose.
```
