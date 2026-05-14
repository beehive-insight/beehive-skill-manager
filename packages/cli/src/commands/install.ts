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
  getWorkspaceTarball,
  installFilesFromExtractedDir,
  parseSkillSpec,
  pushManagedFilesToWorkspace,
  readArtifactTarball,
  readDirSkillVersion,
  readProjectManifestSkills,
  readSkillMeta,
  removeTempDir,
  SKILL_META_FILENAME,
  updateProjectStateFromDisk
} from "@beehive-insight/skills-core";
import type { CommonCliOptions, SkillArtifact } from "@beehive-insight/skills-core";
import { addCommonOptions } from "./common.js";

type InstallOptions = CommonCliOptions & { yes: boolean };

async function resolveArtifactPath(params: { artifactDir: string; skillId: string; version: string }): Promise<string> {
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

function inferVersionFromArtifactPath(params: { artifactPath: string; skillId: string }): string | undefined {
  const base = path.basename(params.artifactPath);
  const prefix = `${params.skillId}@`;
  if (!base.startsWith(prefix)) return undefined;
  const rest = base.slice(prefix.length);
  const idx = rest.lastIndexOf(".");
  const v = (idx >= 0 ? rest.slice(0, idx) : rest).trim();
  return v || undefined;
}

async function backupDir(dir: string): Promise<string> {
  const ts = new Date().toISOString().replaceAll(":", "-");
  const backup = `${dir}.backup.${ts}`;
  await fs.rename(dir, backup);
  return backup;
}

export function registerInstallCommand(params: { program: Command; configService: ConfigService }): void {
  addCommonOptions(
    params.program
      .command("install")
      .argument("[skill...]")
      .option("--yes", "跳过部分确认（drift 场景仍需要明确策略）", false)
      .action(async (args: string[], options: InstallOptions) => {
        const cwd = process.cwd();
        const manifestFound = await findProjectManifest({ cwd });
        const projectDir = manifestFound?.projectDir ?? cwd;
        const skills =
          args.length > 0
            ? args
            : await (async () => {
                if (!manifestFound) return [];
                return await readProjectManifestSkills({ manifestPath: manifestFound.manifestPath });
              })();
        if (skills.length === 0) {
          process.stderr.write("未指定要安装的 skills，且未找到/未配置 beehive-manifest\n");
          process.exitCode = 1;
          return;
        }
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
        const onExisting = (config.install?.strategy?.onExisting ?? "prompt") as string;
        const onDrift = (config.install?.strategy?.onDrift ?? "prompt") as string;
        const source = (config.install?.source?.default ?? "workspace") as "workspace" | "dir" | "artifact";

        if (source === "artifact" && config.install?.source?.artifact && skills.length > 1) {
          process.stderr.write("source=artifact 且指定了 install.source.artifact 时，一次只能安装一个 skill\n");
          process.exitCode = 1;
          return;
        }

        for (const spec of skills) {
          const parsed = parseSkillSpec(spec);
          const skillId = parsed.skillId;
          let version =
            parsed.version ??
            (source === "artifact" && config.install?.source?.artifact
              ? inferVersionFromArtifactPath({ artifactPath: config.install.source.artifact, skillId })
              : undefined);

          if (source === "dir") {
            const dirVersion = await readDirSkillVersion({ rootDir: String(config.install?.source?.dir), skillId });
            if (version && version !== dirVersion) {
              process.stderr.write(`dir skill 版本不一致: ${skillId}（参数=${version}，目录=${dirVersion}）\n`);
              process.exitCode = 1;
              continue;
            }
            version = dirVersion;
          }
          if (!version) {
            process.stderr.write(`缺少 version: ${spec}\n`);
            process.stderr.write("请使用 <skillId>@<version>，例如: skill-foo@1.2.3\n");
            process.exitCode = 1;
            continue;
          }
          const skillDir = getSkillDir({ projectDir, target, config, skillId });

          const exists = await fileExists(skillDir);
          if (exists) {
            const meta = await readSkillMeta(path.join(skillDir, SKILL_META_FILENAME));
            const driftRes = await detectDrift({ skillDir, meta });
            const isDrift = driftRes.drift;

            if (isDrift && onDrift === "fail") {
              process.stderr.write(`检测到 drift，已拒绝: ${skillId}\n`);
              process.exitCode = 1;
              continue;
            }

            if (!isDrift && onExisting === "noop") {
              process.stdout.write(`已存在，跳过: ${skillId}\n`);
              continue;
            }

            if (!isDrift && onExisting === "overwrite-managed") {
              await fs.rm(skillDir, { recursive: true, force: true });
            } else {
              if (options.yes) {
                process.stderr.write(`需要确认但指定了 --yes，已拒绝: ${skillId}\n`);
                process.exitCode = 1;
                continue;
              }

              const action = await promptDriftAction({
                skillId,
                skillDir,
                target: isDrift ? "drift" : "existing",
                drift: driftRes,
                allowBackup,
                allowDiscard,
                allowPush
              });

              if (action === "abort") {
                process.stderr.write(`已取消: ${skillId}\n`);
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
                await pushManagedFilesToWorkspace({ workspaceDir, skillDir, meta, overwrite: true });
                await fs.rm(skillDir, { recursive: true, force: true });
              }
              if (action === "discard") {
                await fs.rm(skillDir, { recursive: true, force: true });
              }
              if (action === "backup") {
                const backup = await backupDir(skillDir);
                process.stdout.write(`已备份到: ${backup}\n`);
              }
            }
          }

          let tarballRes: { tarball: Buffer; artifact?: SkillArtifact };
          if (source === "workspace") {
            tarballRes = await getWorkspaceTarball({ workspaceDir: String(config.workspace?.dir), skillId, version });
          } else if (source === "dir") {
            tarballRes = await getDirTarball({ rootDir: String(config.install?.source?.dir), skillId });
          } else {
            tarballRes = await readArtifactTarball({
              artifactPath: config.install?.source?.artifact
                ? config.install.source.artifact
                : await resolveArtifactPath({
                    artifactDir: String(config.install?.source?.artifactDir),
                    skillId,
                    version
                  })
            });
          }

          const tempDir = await createTempDir("beehive-install-");
          try {
            const extracted = await extractTarballToTempDir({ tarball: tarballRes.tarball, tempDir });
            const res = await installFilesFromExtractedDir({
              extractedDir: extracted,
              projectDir,
              target,
              config,
              skillId,
              packageName: parsed.packageName,
              version,
              source: source === "workspace" ? "workspace" : source === "dir" ? "dir" : "unknown",
              artifact: tarballRes.artifact
            });

            process.stdout.write(`已安装: ${res.meta.id}@${res.meta.version}\n`);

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
