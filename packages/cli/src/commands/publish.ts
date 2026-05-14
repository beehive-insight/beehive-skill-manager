import type { Command } from "commander";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import {
  computeSkillContentHashFromSkillDir,
  ConfigService,
  ensureDir,
  fileExists,
  getWorkspacePackageSkillDir,
  getWorkspacePackagesDir,
  getWorkspaceStorageArtifactPath,
  normalizeRequestedVersion,
  packDirToTgzFile,
  readDirSkillDecl,
  readFileAsBuffer,
  readSkillDeclJsonFromSkillDir,
  writeSkillDeclJsonToSkillDir
} from "@beehive-insight/skills-core";
import type { CommonCliOptions } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

function assertSafeSkillId(skillId: string): string {
  const v = skillId.trim();
  if (!v) throw new Error("skillId 为空");
  if (v.includes("/") || v.includes("\\")) throw new Error(`非法 skillId: ${skillId}`);
  if (v.includes("..")) throw new Error(`非法 skillId: ${skillId}`);
  return v;
}

async function sha256File(p: string): Promise<string> {
  const buf = await readFileAsBuffer(p);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

async function readSkillDeclForPublish(params: {
  workspaceDir: string;
  skillId: string;
}): Promise<{ id: string; version: string; files?: string[] }> {
  const packagesDir = getWorkspacePackagesDir({ workspaceDir: params.workspaceDir });
  const decl = await readDirSkillDecl({ rootDir: packagesDir, skillId: params.skillId });
  return { id: decl.id, version: decl.version, files: decl.files };
}

export function registerPublishCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program
      .command("publish")
      .argument("<skill...>")
      .action(async (skills: string[], options: CommonCliOptions) => {
        const cwd = process.cwd();
        const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
        const { config } = await params.configService.loadEffectiveConfig({ cwd, cliOverrides });
        const errs = params.configService.validateConfig(config);
        if (errs.length) {
          for (const e of errs) process.stderr.write(`${e}\n`);
          process.exitCode = 1;
          return;
        }

        const workspaceDir = config.workspace?.dir;
        if (!workspaceDir) {
          process.stderr.write("workspace.dir 缺失，无法 publish\n");
          process.exitCode = 1;
          return;
        }

        try {
          for (const raw of skills) {
            const skillId = assertSafeSkillId(raw);
            const pkgDir = getWorkspacePackageSkillDir({ workspaceDir, skillId });
            if (!(await fileExists(pkgDir))) throw new Error(`workspace packages skill 不存在: ${pkgDir}`);

            const decl = await readSkillDeclForPublish({ workspaceDir, skillId });
            const version = normalizeRequestedVersion(decl.version);
            const artifactPath = getWorkspaceStorageArtifactPath({ workspaceDir, skillId, version });
            const artifactDir = path.dirname(artifactPath);
            await ensureDir(artifactDir);

            if (await fileExists(path.join(pkgDir, "beehive-skill.json"))) {
              const declJson = await readSkillDeclJsonFromSkillDir(pkgDir);
              declJson.contentHash = await computeSkillContentHashFromSkillDir({ skillDir: pkgDir });
              await writeSkillDeclJsonToSkillDir(pkgDir, declJson);
            }

            const tmpDir = await fs.mkdtemp(path.join(artifactDir, ".beehive-publish-"));
            const tmpFile = path.join(tmpDir, `${skillId}@${version}.tgz`);
            try {
              await packDirToTgzFile({ sourceDir: pkgDir, outFile: tmpFile, declFiles: decl.files });

              if (await fileExists(artifactPath)) {
                const [existingHash, newHash] = await Promise.all([sha256File(artifactPath), sha256File(tmpFile)]);
                if (existingHash !== newHash) {
                  throw new Error(
                    `版本不可变：同版本已发布但内容不一致\n` + `skillId: ${skillId}\n` + `version: ${version}\n` + `artifact: ${artifactPath}`
                  );
                }
                process.stdout.write(`已存在且内容一致: ${artifactPath}\n`);
                continue;
              }

              await fs.rename(tmpFile, artifactPath);
              process.stdout.write(`已发布: ${artifactPath}\n`);
            } finally {
              await fs.rm(tmpDir, { recursive: true, force: true });
            }
          }
        } catch (e) {
          process.stderr.write(`${String((e as Error | undefined)?.message ?? e)}\n`);
          process.exitCode = 1;
        }
      })
  );
}
