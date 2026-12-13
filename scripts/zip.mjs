// Builds dist/typst-web-extras-<version>.zip with only the files the extension needs.
// The files are first copied to dist/build/ (load that folder to test the exact
// package), then zipped with manifest.json at the root and "/" path separators.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const build = join(root, "dist", "build");
const out = join(root, "dist", `typst-web-extras-${version}.zip`);

const files = ["manifest.json", "icons", "src", "vendor"];
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
for (const f of files) cpSync(join(root, f), join(build, f), { recursive: true });
rmSync(join(build, "vendor", "typstyle", "typstyle_wasm.d.ts"), { force: true }); // types only

rmSync(out, { force: true });
// bsdtar (built into Windows 10+ and macOS) writes ZIP entries with "/" separators.
const bsdtar = join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe"); // not Git's GNU tar
execFileSync(process.platform === "win32" ? bsdtar : "zip", process.platform === "win32"
  ? ["-a", "-cf", out, ...files]
  : ["-r", "-X", out, ...files], { cwd: build });

const sha = createHash("sha256").update(readFileSync(out)).digest("hex");
console.log(`Created ${out}\nSHA-256 ${sha}`);
