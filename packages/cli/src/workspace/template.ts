import path from "node:path";
import { fileURLToPath } from "node:url";

import { copyDir, fileExists, ensureDir } from "../utils/fs.js";

export class WorkspaceTemplateService {
  getTemplateWorkspaceRoot(): string {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    return path.join(__dirname, "..", "templates", "workspace");
  }

  async ensureWorkspaceTemplate(params: { workspaceDir: string; force: boolean }): Promise<{ created: boolean }> {
    await ensureDir(params.workspaceDir);

    const workspacePkgJson = path.join(params.workspaceDir, "package.json");
    const hasWorkspace = await fileExists(workspacePkgJson);
    const tplRoot = this.getTemplateWorkspaceRoot();

    if (!hasWorkspace) {
      await copyDir(tplRoot, params.workspaceDir, { overwrite: false });
      return { created: true };
    }

    if (params.force) {
      await copyDir(tplRoot, params.workspaceDir, { overwrite: true });
    }

    return { created: false };
  }
}

