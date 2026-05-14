import { existsSync, copyFileSync, unlinkSync } from "fs";
import { resolve } from "path";
const wipRoot = process.cwd();

const pkgPath = resolve(wipRoot, "package.json");
const backupPath = pkgPath + ".bak";

if (existsSync(backupPath)) {
  copyFileSync(backupPath, pkgPath);
  unlinkSync(backupPath);
  console.log("[postpack] Restored original package.json");
}
