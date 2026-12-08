// Copies the typstyle WebAssembly build from node_modules into vendor/typstyle,
// which is what the extension loads at runtime (no bundler needed).
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "@typstyle", "typstyle-wasm-bundler");
const dest = join(root, "vendor", "typstyle");

mkdirSync(dest, { recursive: true });
for (const f of ["typstyle_wasm_bg.js", "typstyle_wasm_bg.wasm", "typstyle_wasm.d.ts", "LICENSE"]) {
  copyFileSync(join(src, f), join(dest, f));
}
const { version } = JSON.parse(readFileSync(join(src, "package.json"), "utf8"));
console.log(`typstyle ${version} copied to vendor/typstyle`);
