import fs from "node:fs/promises";
import path from "node:path";

import { fileExists, ensureDir } from "../utils/fs.js";

export class WorkspaceTemplateService {
  async ensureWorkspaceTemplate(params: { workspaceDir: string; force: boolean }): Promise<{ created: boolean }> {
    await ensureDir(params.workspaceDir);

    const storageDir = path.join(params.workspaceDir, "storage");
    const hadStorage = await fileExists(storageDir);
    await ensureDir(storageDir);

    const workspacePkgJson = path.join(params.workspaceDir, "package.json");
    const hasWorkspace = await fileExists(workspacePkgJson);

    if (!hasWorkspace && params.force) {
      await ensureDir(path.join(params.workspaceDir, "packages"));
      const pkg = { name: "beehive-skills-workspace", private: true };
      await fs.writeFile(workspacePkgJson, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

      // pnpm-workspace.yaml is not required
      // await fs.writeFile(
      //   path.join(params.workspaceDir, "pnpm-workspace.yaml"),
      //   ["packages:", "  - 'packages/*'", ""].join("\n"),
      //   "utf8"
      // );

      await fs.writeFile(path.join(params.workspaceDir, "README.md"), "# beehive skills workspace\n", "utf8");
      return { created: true };
    }

    return { created: !hadStorage };
  }
}
