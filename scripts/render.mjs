// Renders HTML/SVG store and icon assets to PNG with headless Chrome.
//   node scripts/render.mjs <input.svg|.html> <output.png> <width> <height>
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, extname } from "node:path";
import { pathToFileURL } from "node:url";

const [input, output, w, h] = process.argv.slice(2);
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const dir = mkdtempSync(join(tmpdir(), "render-"));
let page = resolve(input);
if (extname(input) === ".svg") {
  page = join(dir, "page.html");
  const svg = readFileSync(input, "utf8").replace(/width="\d+" height="\d+"/, `width="${w}" height="${h}"`);
  writeFileSync(page, `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`);
}
execFileSync(CHROME, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
  "--default-background-color=00000000", `--user-data-dir=${join(dir, "profile")}`,
  `--window-size=${w},${h}`, `--screenshot=${resolve(output)}`, pathToFileURL(page).href,
], { stdio: "ignore" });
rmSync(dir, { recursive: true, force: true });
console.log(`${output} (${w}x${h})`);
