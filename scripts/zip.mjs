// Builds dist/typst-web-extras-<version>.zip with only the files the extension needs.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const out = join(root, "dist", `typst-web-extras-${version}.zip`);
mkdirSync(dirname(out), { recursive: true });
rmSync(out, { force: true });

const files = ["manifest.json", "src", "vendor"];
if (process.platform === "win32") {
  execFileSync("powershell", [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path ${files.map((f) => `'${join(root, f)}'`).join(",")} -DestinationPath '${out}'`,
  ]);
} else {
  execFileSync("zip", ["-r", out, ...files], { cwd: root });
}
console.log(`Created ${out}`);
