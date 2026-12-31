// Next.js static export on Windows writes per-page navigation data as nested folders
// (out/fire/__next.!KGFwcCk/fire/__PAGE__.txt) because it only turns "/" into "." and Windows
// paths use "\". The browser asks for the dot-named file (__next.!KGFwcCk.fire.__PAGE__.txt),
// gets index.html from the hosting rewrite instead, and menu clicks break. This flattens them.
// On Linux/macOS there are no such folders, so it does nothing.
import { copyFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, relative, sep } from "node:path";

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)],
  );
}

let fixed = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name);
    if (!entry.name.startsWith("__next.")) {
      walk(path);
      continue;
    }
    for (const file of filesUnder(path)) {
      copyFileSync(file, join(dir, relative(dir, file).split(sep).join(".")));
      fixed++;
    }
    rmSync(path, { recursive: true });
  }
}

if (existsSync("out")) walk("out");
console.log(`fix-export-segments: renamed ${fixed} file(s)`);
