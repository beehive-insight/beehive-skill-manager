import type { Command } from "commander";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { promptDriftAction } from "../flows/drift-prompt.js";
import {
  ConfigService,
  createTempDir,
  detectDrift,
  extractTarballToTempDir,
  fileExists,
  findProjectManifest,
  getDirTarball,
  getSkillDir,
  getSkillIdFromPackageName,
  getSkillsRootDir,
  getWorkspaceTarball,
  installFilesFromExtractedDir,
  normalizeRequestedVersion,
  parseSkillSpec,
  pushManagedFilesToWorkspace,
  readArtifactTarball,
  readDirSkillVersion,
  readProjectManifestSkills,
  readSkillMeta,
  removeTempDir,
  scanInstalledSkills,
  SKILL_META_FILENAME,
  updateProjectStateFromDisk
} from "@beehive-insight/skills-core";
import type { CommonCliOptions, SkillArtifact } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

type UpgradeOptions = CommonCliOptions & { all: boolean; to?: string; yes: boolean };

async function resolveArtifactPath(params: {
  artifactDir: string;
  skillId: string;
  version: string;
}): Promise<string> {
  const dir = path.resolve(params.artifactDir);
  const candidates = [
    path.join(dir, params.skillId, `${params.skillId}@${params.version}.tgz`),
    path.join(dir, `${params.skillId}@${params.version}.tgz`),
    path.join(dir, params.skillId, `${params.skillId}@${params.version}.tar`),
    path.join(dir, `${params.skillId}@${params.version}.tar`)
  ];
  for (const p of candidates) {
    if (await fileExists(p)) return p;
  }
  throw new Error(`未找到 artifact: ${params.skillId}@${params.version}`);
}

async function backupDir(dir: string): Promise<string> {
  const ts = new Date().toISOString().replaceAll(":", "-");
  const backup = `${dir}.backup.${ts}`;
  await fs.rename(dir, backup);
  return backup;
}

export function registerUpgradeCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program
      .command("upgrade")
      .argument("[skill...]")
      .option("--all", "升级所有已安装 skills", false)
      .option("--to <version>", "升级到指定版本（否则默认 latest）")
      .option("--yes", "跳过部分确认（drift 场景仍需要明确策略）", false)
      .action(async (skills: string[], options: UpgradeOptions) => {
        const cwd = process.cwd();
        const manifestFound = await findProjectManifest({ cwd });
        const projectDir = manifestFound?.projectDir ?? cwd;
        const cliOverrides = params.configService.buildCliOverridesFromOptions(options);
        const { config } = await params.configService.loadEffectiveConfig({ cwd: projectDir, cliOverrides });
        const errs = params.configService.validateConfig(config);
        if (errs.length) {
          for (const e of errs) process.stderr.write(`${e}\n`);
          process.exitCode = 1;
          return;
        }

        const target = (config.targets?.default ?? "trae") as string;
        const allowBackup = Boolean(config.install?.actions?.allowed?.allowBackup);
        const allowDiscard = Boolean(config.install?.actions?.allowed?.allowDiscard);
        const allowPush = Boolean(config.install?.actions?.allowed?.allowPush);
        const onDrift = (config.install?.strategy?.onDrift ?? "prompt") as string;

        const source = (config.install?.source?.default ?? "workspace") as "workspace" | "dir" | "artifact";

        const skillsRoot = getSkillsRootDir({ projectDir, target, config });
        const scan = await scanInstalledSkills(skillsRoot);
        if (scan.errors.length) {
          for (const e of scan.errors) {
            process.stderr.write(`无法读取 meta: ${e.skillDir}\n`);
            process.stderr.write(`${String((e.error as Error | undefined)?.message ?? e.error)}\n`);
          }
          process.exitCode = 1;
        }

        const requestedVersion = options.to ? normalizeRequestedVersion(options.to) : undefined;
        const manifestSpecs =
          !options.all && skills.length === 0 && !requestedVersion
            ? await (async () => {
                if (!manifestFound) return [];
                return await readProjectManifestSkills({ manifestPath: manifestFound.manifestPath });
              })()
            : [];
        if (!requestedVersion && source !== "dir" && manifestSpecs.length === 0) {
          process.stderr.write("upgrade 需要显式指定 --to <version>，或在 beehive-manifest 中声明 skills\n");
          process.exitCode = 1;
          return;
        }

        if (source === "artifact" && config.install?.source?.artifact && !options.all && skills.length > 1) {
          process.stderr.write("source=artifact 且指定了 install.source.artifact 时，一次只能升级一个 skill\n");
          process.exitCode = 1;
          return;
        }

        const targets: Array<{ skillId: string; skillDir: string; currentVersion: string; targetVersion?: string }> = [];

        if (options.all) {
          for (const s of scan.skills) {
            targets.push({ skillId: s.meta.id, skillDir: s.dir, currentVersion: s.meta.version });
          }
        } else if (manifestSpecs.length > 0) {
          for (const spec of manifestSpecs) {
            const parsed = parseSkillSpec(spec);
            if (!parsed.version) {
              process.stderr.write(`manifest skill 缺少 version: ${spec}\n`);
              process.exitCode = 1;
              continue;
            }
            const skillId = parsed.skillId;
            const targetVersion = parsed.version;
            const installed = scan.skills.find((s) => s.meta.id === skillId);
            if (!installed) {
              process.stderr.write(`未找到 skill: ${skillId}\n`);
              process.exitCode = 1;
              continue;
            }
            targets.push({ skillId: installed.meta.id, skillDir: installed.dir, currentVersion: installed.meta.version, targetVersion });
          }
        } else {
          for (const arg of skills) {
            if (arg.startsWith("@") || arg.includes("/")) {
              const skillId = getSkillIdFromPackageName(arg);
              const installed = scan.skills.find((s) => s.meta.id === skillId);
              if (!installed) {
                process.stderr.write(`未找到 skill: ${skillId}\n`);
                process.exitCode = 1;
                continue;
              }
              targets.push({
                skillId: installed.meta.id,
                skillDir: installed.dir,
                currentVersion: installed.meta.version,
                targetVersion: requestedVersion
              });
            } else {
              const installed = scan.skills.find((s) => s.meta.id === arg);
              if (!installed) {
                process.stderr.write(`未找到 skill: ${arg}\n`);
                process.exitCode = 1;
                continue;
              }
              targets.push({
                skillId: installed.meta.id,
                skillDir: installed.dir,
                currentVersion: installed.meta.version,
                targetVersion: requestedVersion
              });
            }
          }
        }

        if (!options.all && targets.length === 0) {
          process.stderr.write("未指定要升级的 skill（可用 --all）\n");
          process.exitCode = 1;
          return;
        }

        for (const t of targets) {
          const meta = await readSkillMeta(path.join(t.skillDir, SKILL_META_FILENAME));
          const driftRes = await detectDrift({ skillDir: t.skillDir, meta });

          if (driftRes.drift) {
            if (onDrift === "fail") {
              process.stderr.write(`检测到 drift，已拒绝: ${t.skillId}\n`);
              process.exitCode = 1;
              continue;
            }
            if (options.yes) {
              process.stderr.write(`检测到 drift 且指定了 --yes，已拒绝: ${t.skillId}\n`);
              process.exitCode = 1;
              continue;
            }

            const action = await promptDriftAction({
              skillId: t.skillId,
              skillDir: t.skillDir,
              target: "drift",
              drift: driftRes,
              allowBackup,
              allowDiscard,
              allowPush
            });

            if (action === "abort") {
              process.stderr.write(`已取消: ${t.skillId}\n`);
              process.exitCode = 1;
              continue;
            }
            if (action === "push") {
              const workspaceDir = config.workspace?.dir;
              if (!workspaceDir) {
                process.stderr.write("workspace.dir 缺失，无法 push\n");
                process.exitCode = 1;
                continue;
              }
              if (!meta) {
                process.stderr.write(`缺少 ${SKILL_META_FILENAME}，无法 push\n`);
                process.exitCode = 1;
                continue;
              }
              await pushManagedFilesToWorkspace({ workspaceDir, skillDir: t.skillDir, meta, overwrite: true });
              await fs.rm(t.skillDir, { recursive: true, force: true });
            }
            if (action === "discard") {
              await fs.rm(t.skillDir, { recursive: true, force: true });
            }
            if (action === "backup") {
              const backup = await backupDir(t.skillDir);
              process.stdout.write(`已备份到: ${backup}\n`);
            }
          } else {
          }

          let targetVersion = t.targetVersion ?? requestedVersion;
          if (source === "dir") {
            const dirVersion = await readDirSkillVersion({ rootDir: String(config.install?.source?.dir), skillId: t.skillId });
            if (targetVersion && targetVersion !== dirVersion) {
              process.stderr.write(`dir skill 版本不一致: ${t.skillId}（参数=${targetVersion}，目录=${dirVersion}）\n`);
              process.exitCode = 1;
              continue;
            }
            targetVersion = dirVersion;
          }
          if (!targetVersion) {
            process.stderr.write("upgrade 需要显式指定 --to <version>\n");
            process.exitCode = 1;
            continue;
          }

          if (!driftRes.drift && targetVersion === t.currentVersion) {
            process.stdout.write(`已是目标版本，跳过: ${t.skillId}@${t.currentVersion}\n`);
            continue;
          }

          if (await fileExists(t.skillDir)) await fs.rm(t.skillDir, { recursive: true, force: true });

          let tarballRes: { tarball: Buffer; artifact?: SkillArtifact };
          if (source === "workspace") {
            tarballRes = await getWorkspaceTarball({ workspaceDir: String(config.workspace?.dir), skillId: t.skillId, version: targetVersion });
          } else if (source === "dir") {
            tarballRes = await getDirTarball({ rootDir: String(config.install?.source?.dir), skillId: t.skillId });
          } else {
            tarballRes = await readArtifactTarball({
              artifactPath: config.install?.source?.artifact
                ? config.install.source.artifact
                : await resolveArtifactPath({
                    artifactDir: String(config.install?.source?.artifactDir),
                    skillId: t.skillId,
                    version: targetVersion
                  })
            });
          }

          const tempDir = await createTempDir("beehive-upgrade-");
          try {
            const extracted = await extractTarballToTempDir({ tarball: tarballRes.tarball, tempDir });
            const res = await installFilesFromExtractedDir({
              extractedDir: extracted,
              projectDir,
              target,
              config,
              skillId: t.skillId,
              version: targetVersion,
              source: source === "workspace" ? "workspace" : source === "dir" ? "dir" : "unknown",
              artifact: tarballRes.artifact
            });
            process.stdout.write(`已升级: ${t.skillId}@${t.currentVersion} -> ${res.meta.id}@${res.meta.version}\n`);

            try {
              const stateRes = await updateProjectStateFromDisk({ projectDir, target, config });
              if (stateRes.errors.length) {
                for (const e of stateRes.errors) {
                  process.stderr.write(`state 写入时无法读取 meta: ${e.skillDir}\n`);
                  process.stderr.write(`${String((e.error as Error | undefined)?.message ?? e.error)}\n`);
                }
                process.exitCode = 1;
              }
            } catch (e) {
              process.stderr.write("state 写入失败\n");
              process.stderr.write(`${String((e as Error | undefined)?.message ?? e)}\n`);
              process.exitCode = 1;
            }
          } finally {
            await removeTempDir(tempDir);
          }
        }
      })
  );
}
