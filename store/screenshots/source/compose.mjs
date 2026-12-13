// Builds the store screenshots (1280×800) from captures in this folder.
//   node compose.mjs <repo> : writes <repo>/store/screenshots/*.png
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = process.argv[2];
const W = 1280, H = 800, BAND = 76;
const SRC = { w: 1517, h: 784 };

/** A crop of `src` (source px) drawn at (x, y) with width w. */
function crop(src, [sx, sy, sw, sh], x, y, w, { frame = false, srcW = SRC.w } = {}) {
  const s = w / sw;
  const h = Math.round(sh * s);
  const style = frame
    ? "border-radius:8px;box-shadow:0 0 0 1px rgba(255,255,255,.14),0 18px 50px rgba(0,0,0,.6);"
    : "";
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:hidden;${style}">
    <img src="${pathToFileURL(join(here, src)).href}" style="position:absolute;left:${-sx * s}px;top:${-sy * s}px;width:${srcW * s}px">
  </div>`;
}

const pill = (text, x, y) =>
  `<div style="position:absolute;left:${x}px;top:${y}px;background:#4f8ef7;color:#fff;font:600 15px/1 Inter,'Segoe UI',sans-serif;padding:7px 12px;border-radius:999px;box-shadow:0 6px 18px rgba(0,0,0,.45)">${text}</div>`;

function page(title, subtitle, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#111015}
  .band{position:absolute;left:0;top:0;width:${W}px;height:${BAND}px;background:#111015;z-index:2;box-shadow:0 1px 0 rgba(255,255,255,.08)}
  .band h1{margin:0;position:absolute;left:32px;top:13px;color:#fff;font:600 25px/1.2 Inter,'Segoe UI',sans-serif}
  .band p{margin:0;position:absolute;left:32px;top:46px;color:#a3a7b7;font:400 15px/1.2 Inter,'Segoe UI',sans-serif}
  .dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#4f8ef7;margin-left:10px;vertical-align:middle;position:relative;top:-2px}
  </style></head><body><div class="band"><h1>${title}<span class="dot"></span></h1><p>${subtitle}</p></div>${body}</body></html>`;
}

const AREA = H - BAND; // 724
const shots = [
  {
    file: "1-editor-context-menu.png",
    html: page(
      "Right-click in the editor",
      "Actions for what is under the pointer: math, text or a package import. Plus cut/copy/paste, Format and Show in preview.",
      // main: editor + menus (left part), scaled to fill the area
      crop("ctx-math.jpg", [0, 30, 1333, 754], 0, BAND, W) +
        // The text menu and its Heading submenu, cut out on their own.
        crop("ctx-text.jpg", [201, 233, 199, 438], 860, 150, 230, { frame: true }) +
        crop("ctx-text.jpg", [398, 388, 157, 141], 1086, 330, 182, { frame: true }) +
        pill("Math", 612, 368) +
        pill("Text", 860, 112),
    ),
  },
  {
    file: "2-package-versions.png",
    html: page(
      "Package updates and versions",
      "Check the imports for updates, browse every published version, compare their files, switch to one or download it.",
      crop("versions.jpg", [382, 48, 753, 688], 24, BAND + 16, 680, { frame: true }) +
        crop("changes.jpg", [382, 116, 753, 360], 640, BAND + 30, 610, { frame: true }) +
        crop("report.jpg", [410, 216, 697, 351], 700, 440, 556, { frame: true }),
    ),
  },
  {
    file: "3-view-menu.png",
    html: page(
      "Layout and editor options in the View menu",
      "Compact layout, Zen mode, floating outline, editor extras, smooth preview and smarter preview clicks. Ours carry a blue dot.",
      crop("view-menu.jpg", [0, 0, 1386, 784], 0, BAND, W),
    ),
  },
  {
    file: "4-folder-colors.png",
    html: page(
      "Folder names and colors",
      "Whole folder names on every card. Right-click a folder for one of 12 colors, synced with your Chrome profile.",
      crop("folders-grid.jpg", [40, 200, 1110, 300], 24, BAND + 12, 1232) +
        crop("folders-list.jpg", [40, 255, 1477, 260], 24, 486, 1232, { frame: true }) +
        pill("List view", 40, 462),
    ),
  },
  {
    file: "5-upload-zip-root.png",
    html: page(
      "Upload a folder or a ZIP to the project root",
      "Restore a backup in one step, with a safety copy of whatever gets overwritten.",
      crop("upload.png", [0, 40, 1280, AREA], 0, BAND, W, { srcW: 1280 }),
    ),
  },
];

for (const s of shots) {
  const html = join(here, s.file.replace(".png", ".html"));
  writeFileSync(html, s.html);
  const out = join(repo, "store", "screenshots", s.file);
  execFileSync("node", [join(repo, "scripts", "render.mjs"), html, out, String(W), String(H)], { stdio: "inherit" });
}
