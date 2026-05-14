import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";

const wipRoot = process.cwd();

const pkgPath = resolve(wipRoot, "package.json");
const backupPath = pkgPath + ".bak";

const original = readFileSync(pkgPath, "utf-8");
writeFileSync(backupPath, original); // 备份

const pkg = JSON.parse(original);
let changed = false;

for (const key in pkg.dependencies) {
  if (pkg.dependencies[key].startsWith("workspace")) {
    delete pkg.dependencies[key];
    changed = true;
  }
}

for (const key in pkg.devDependencies) {
  if (pkg.devDependencies[key].startsWith("workspace")) {
    delete pkg.devDependencies[key];
    changed = true;
  }
}

if (changed) {
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log("[prepack] Removed internal deps for publishing");
}
