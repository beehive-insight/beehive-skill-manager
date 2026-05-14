import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";

import {
  computeSkillContentHashFromSkillDir,
  createTempDir,
  ensureDir,
  fileExists,
  getWorkspacePackageSkillDir,
  getWorkspacePackagesDir,
  getWorkspaceStorageArtifactPath,
  packDirToTgzFile,
  readDirSkillDecl,
  readSkillDeclJsonFromSkillDir,
  removeTempDir,
  sha256File,
  writeSkillDeclJsonToSkillDir
} from "@beehive-insight/skills-core";
import type {
  WorkspaceArtifact,
  WorkspaceDocResponse,
  WorkspaceImportResponse,
  WorkspacePublishResponse,
  WorkspaceSkill,
  WorkspaceSkillFile,
  WorkspaceSummary
} from "@beehive-insight/skills-contracts";
import { badRequest, escapeRegExp, loadWorkspaceConfig, safeCopyDir, validateSkillId, validateVersion } from "./_utils.js";

const router = Router();

router.get("/summary", async (_req, res, next) => {
  try {
    const { workspaceDir, packagesDir, storageDir } = await loadWorkspaceConfig();
    const packagesExists = await fileExists(packagesDir);
    const storageExists = await fileExists(storageDir);
    const out: WorkspaceSummary = { workspaceDir, packagesDir, storageDir, packagesExists, storageExists };
    res.status(200).json(out);
  } catch (e) {
    next(e);
  }
});

router.get("/skills", async (_req, res, next) => {
  try {
    const { packagesDir } = await loadWorkspaceConfig();
    if (!(await fileExists(packagesDir))) {
      res.status(200).json([] satisfies WorkspaceSkill[]);
      return;
    }

    const dirents = await fs.readdir(packagesDir, { withFileTypes: true });
    const skills: WorkspaceSkill[] = [];

    for (const ent of dirents) {
      if (!ent.isDirectory()) continue;
      const id = ent.name;
      if (!/^[a-z0-9][a-z0-9-_]*$/i.test(id)) continue;
      const dir = getWorkspacePackageSkillDir({ workspaceDir: path.dirname(packagesDir), skillId: id });
      const hasDoc = await fileExists(path.join(dir, "SKILL.md"));
      const errors: string[] = [];
      let version: string | undefined;
      let files: string[] | undefined;
      let updatedAt: string | undefined;
      let contentHash: string | undefined;
      try {
        const decl = await readDirSkillDecl({ rootDir: packagesDir, skillId: id });
        version = decl.version;
        files = decl.files;
        updatedAt = decl.updatedAt;
        contentHash = decl.contentHash;
      } catch (e) {
        errors.push(String((e as Error | undefined)?.message ?? e));
      }
      skills.push({ id, version, dir, hasDoc, files, updatedAt, contentHash, errors: errors.length > 0 ? errors : undefined });
    }

    skills.sort((a, b) => a.id.localeCompare(b.id));
    res.status(200).json(skills);
  } catch (e) {
    next(e);
  }
});

router.get("/artifacts", async (_req, res, next) => {
  try {
    const { storageDir } = await loadWorkspaceConfig();
    if (!(await fileExists(storageDir))) {
      res.status(200).json([] satisfies WorkspaceArtifact[]);
      return;
    }

    const out: WorkspaceArtifact[] = [];
    const skillDirs = await fs.readdir(storageDir, { withFileTypes: true });
    for (const d of skillDirs) {
      if (!d.isDirectory()) continue;
      const skillId = d.name;
      const base = path.join(storageDir, skillId);
      const files = await fs.readdir(base, { withFileTypes: true });
      for (const f of files) {
        if (!f.isFile()) continue;
        const m = new RegExp(`^${escapeRegExp(skillId)}@(.+)\\.tgz$`).exec(f.name);
        if (!m) continue;
        const version = m[1] ?? "";
        const p = path.join(base, f.name);
        const stat = await fs.stat(p);
        out.push({ skillId, version, path: p, size: stat.size, modifiedAt: stat.mtime.toISOString() });
      }
    }
    out.sort((a, b) => (a.skillId === b.skillId ? a.version.localeCompare(b.version) : a.skillId.localeCompare(b.skillId)));
    res.status(200).json(out);
  } catch (e) {
    next(e);
  }
});

router.post("/artifacts/delete", async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("body 必须是 object");
    const obj = body as Record<string, unknown>;
    const skillId = validateSkillId(String(obj.skillId ?? ""));
    const version = validateVersion(String(obj.version ?? ""));

    const { workspaceDir } = await loadWorkspaceConfig();
    const artifactPath = getWorkspaceStorageArtifactPath({ workspaceDir, skillId, version });
    if (!(await fileExists(artifactPath))) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    await fs.rm(artifactPath, { force: true });
    res.status(200).json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.get("/docs/:skillId", async (req, res, next) => {
  try {
    const skillId = validateSkillId(String(req.params.skillId ?? ""));
    const { workspaceDir } = await loadWorkspaceConfig();
    const skillDir = getWorkspacePackageSkillDir({ workspaceDir, skillId });

    const rawFile = typeof req.query.file === "string" ? req.query.file.trim() : "";
    const filePath = rawFile ? path.posix.normalize(rawFile.replace(/\\/g, "/")) : "SKILL.md";
    const docPath = path.join(skillDir, ...filePath.split("/"));
    if (!(await fileExists(docPath))) {
      res.status(404).json({ error: "not_found" });
      return;
    }

    const stat = await fs.stat(docPath);
    const rawLimit = typeof req.query.limit === "string" ? req.query.limit : undefined;
    const limit = rawLimit ? Number(rawLimit) : 200_000;
    const safeLimit = Number.isFinite(limit) && limit >= 0 ? Math.floor(limit) : 200_000;

    let content: string;
    let truncated = false;
    if (safeLimit === 0 || stat.size <= safeLimit) {
      content = await fs.readFile(docPath, "utf8");
    } else {
      const fh = await fs.open(docPath, "r");
      try {
        const buf = Buffer.allocUnsafe(safeLimit);
        const { bytesRead } = await fh.read(buf, 0, safeLimit, 0);
        content = buf.subarray(0, bytesRead).toString("utf8");
        truncated = true;
      } finally {
        await fh.close();
      }
    }

    const out: WorkspaceDocResponse = { skillId, path: docPath, content, truncated: truncated || undefined, totalSize: stat.size };
    res.status(200).json(out);
  } catch (e) {
    next(e);
  }
});

router.get("/docs/:skillId/files", async (req, res, next) => {
  try {
    const skillId = validateSkillId(String(req.params.skillId ?? ""));
    const { workspaceDir, packagesDir } = await loadWorkspaceConfig();
    const skillDir = getWorkspacePackageSkillDir({ workspaceDir, skillId });

    let decl;
    try {
      decl = await readDirSkillDecl({ rootDir: packagesDir, skillId });
    } catch {
      res.status(404).json({ error: "skill not found or invalid" });
      return;
    }

    const files: WorkspaceSkillFile[] = [];
    const seen = new Set<string>();

    const normalize = (p: string) => path.posix.normalize(p.replace(/\\/g, "/"));

    const addFileOrDir = async (relPath: string) => {
      const normalized = normalize(relPath);
      if (!normalized || seen.has(normalized)) return;
      seen.add(normalized);
      const abs = path.join(skillDir, ...normalized.split("/"));
      const exists = await fileExists(abs);
      if (!exists) return;
      const stat = await fs.stat(abs);
      if (stat.isDirectory()) {
        files.push({ path: normalized, type: "directory" });
        const entries = await fs.readdir(abs, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name === "." || entry.name === "..") continue;
          await addFileOrDir(`${normalized}/${entry.name}`);
        }
      } else {
        files.push({ path: normalized, type: "file", size: stat.size });
      }
    };

    for (const f of decl.files ?? []) {
      await addFileOrDir(f);
    }

    const hasDoc = await fileExists(path.join(skillDir, "SKILL.md"));
    if (hasDoc && !seen.has("SKILL.md")) {
      const stat = await fs.stat(path.join(skillDir, "SKILL.md"));
      files.push({ path: "SKILL.md", type: "file", size: stat.size });
    }

    files.sort((a, b) => {
      if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
      return a.path.localeCompare(b.path);
    });

    res.status(200).json(files);
  } catch (e) {
    next(e);
  }
});

router.post("/import", async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("body 必须是 object");
    const obj = body as Record<string, unknown>;
    const skillId = validateSkillId(String(obj.skillId ?? ""));
    const fromDir = String(obj.fromDir ?? "").trim();
    if (!fromDir) throw badRequest("fromDir 缺失");

    const absFrom = path.resolve(fromDir);
    const statOk = await fs
      .stat(absFrom)
      .then((s) => s.isDirectory())
      .catch(() => false);
    if (!statOk) throw badRequest(`fromDir 不存在或不是目录: ${absFrom}`);

    const declPath = path.join(absFrom, "beehive-skill.json");
    if (!(await fileExists(declPath))) throw badRequest(`fromDir 缺少 beehive-skill.json: ${declPath}`);
    const raw = await fs.readFile(declPath, "utf8");
    const json = JSON.parse(raw) as unknown;
    if (!json || typeof json !== "object" || Array.isArray(json)) throw badRequest(`beehive-skill.json 非对象: ${declPath}`);
    const objDecl = json as Record<string, unknown>;
    if (String(objDecl["id"] ?? "").trim() !== skillId) throw badRequest(`beehive-skill.json id 不匹配: ${objDecl["id"]} != ${skillId}`);

    const { workspaceDir } = await loadWorkspaceConfig();
    const packagesDir = getWorkspacePackagesDir({ workspaceDir });
    const targetDir = getWorkspacePackageSkillDir({ workspaceDir, skillId });
    await ensureDir(packagesDir);

    let backupDir: string | undefined;
    if (await fileExists(targetDir)) {
      const ts = new Date().toISOString().replace(/[:.]/g, "-");
      backupDir = `${targetDir}.backup.${ts}`;
      await fs.rename(targetDir, backupDir);
    }

    try {
      await fs.rm(targetDir, { recursive: true, force: true });
      await safeCopyDir({ fromDir: absFrom, toDir: targetDir });
      const declJson = await readSkillDeclJsonFromSkillDir(targetDir);
      declJson.updatedAt = new Date().toISOString();
      declJson.contentHash = await computeSkillContentHashFromSkillDir({ skillDir: targetDir });
      await writeSkillDeclJsonToSkillDir(targetDir, declJson);
    } catch (e) {
      await fs.rm(targetDir, { recursive: true, force: true });
      if (backupDir && (await fileExists(backupDir))) {
        await fs.rename(backupDir, targetDir);
        backupDir = undefined;
      }
      throw e;
    }

    const out: WorkspaceImportResponse = { skillId, fromDir: absFrom, targetDir, backupDir };
    res.status(200).json(out);
  } catch (e) {
    next(e);
  }
});

router.post("/publish", async (req, res, next) => {
  try {
    const body = (req.body ?? {}) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("body 必须是 object");
    const obj = body as Record<string, unknown>;
    const skillId = validateSkillId(String(obj.skillId ?? ""));

    const { workspaceDir } = await loadWorkspaceConfig();
    const packagesDir = getWorkspacePackagesDir({ workspaceDir });
    const decl = await readDirSkillDecl({ rootDir: packagesDir, skillId });
    const version = decl.version;
    const sourceDir = getWorkspacePackageSkillDir({ workspaceDir, skillId });
    const artifactPath = getWorkspaceStorageArtifactPath({ workspaceDir, skillId, version });

    await ensureDir(path.dirname(artifactPath));
    const tempDir = await createTempDir("beehive-publish-");
    try {
      const declJson = await readSkillDeclJsonFromSkillDir(sourceDir);
      declJson.contentHash = await computeSkillContentHashFromSkillDir({ skillDir: sourceDir });
      await writeSkillDeclJsonToSkillDir(sourceDir, declJson);

      const tmpFile = path.join(tempDir, `${skillId}@${version}.tgz`);
      await packDirToTgzFile({ sourceDir, outFile: tmpFile, declFiles: decl.files });

      if (await fileExists(artifactPath)) {
        const oldHash = await sha256File(artifactPath);
        const newHash = await sha256File(tmpFile);
        if (oldHash.sha256 !== newHash.sha256) throw badRequest(`版本不可变冲突：artifact 已存在且内容不同: ${artifactPath}`);
        const out: WorkspacePublishResponse = {
          skillId,
          version,
          artifactPath,
          sha256: oldHash.sha256,
          size: oldHash.size,
          status: "unchanged"
        };
        res.status(200).json(out);
        return;
      }

      await fs.copyFile(tmpFile, artifactPath);
      await fs.rm(tmpFile, { force: true });
      const hash = await sha256File(artifactPath);
      const out: WorkspacePublishResponse = { skillId, version, artifactPath, sha256: hash.sha256, size: hash.size, status: "created" };
      res.status(200).json(out);
    } finally {
      await removeTempDir(tempDir);
    }
  } catch (e) {
    next(e);
  }
});

export default router;
