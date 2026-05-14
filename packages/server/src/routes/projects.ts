import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";

import type {
  InstallApplyRequest,
  InstallPrepareRequest,
  ProjectRef,
  PushRequest,
  UninstallRequest,
  UpgradeApplyRequest,
  UpgradePrepareRequest
} from "@beehive-insight/skills-contracts";
import { loadStore, nowIso, projectId, saveStore } from "../store/index.js";
import { buildProjectSummary, runDoctor } from "../projects.js";
import { applyInstall, prepareInstall } from "../ops/install.js";
import { applyUpgrade, prepareUpgrade } from "../ops/upgrade.js";
import { applyUninstall } from "../ops/uninstall.js";
import { applyPush } from "../ops/push.js";
import { isPlainObject, loadWorkspaceDirFromCwd, readSource, respondWorkspaceDirMissing } from "./_utils.js";

const router = Router();

router.get("/", async (_req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const store = await loadStore({ workspaceDir });
    res.status(200).json(store.projects);
  } catch (e) {
    next(e);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const body = (req.body ?? {}) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      res.status(400).json({ error: "bad_request", message: "body 必须是 object" });
      return;
    }
    const obj = body as Record<string, unknown>;
    const projectDir = typeof obj.projectDir === "string" ? obj.projectDir.trim() : "";
    const label = typeof obj.label === "string" ? obj.label.trim() : undefined;
    if (!projectDir) {
      res.status(400).json({ error: "bad_request", message: "projectDir 缺失" });
      return;
    }
    const abs = path.resolve(projectDir);
    const statOk = await fs
      .stat(abs)
      .then((s) => s.isDirectory())
      .catch(() => false);
    if (!statOk) {
      res.status(400).json({ error: "bad_request", message: `projectDir 不存在或不是目录: ${abs}` });
      return;
    }

    const id = projectId(abs);
    const store = await loadStore({ workspaceDir });
    const existing = store.projects.find((p) => p.id === id);
    const nextProject: ProjectRef = existing ?? { id, projectDir: abs, label, addedAt: nowIso() };
    nextProject.projectDir = abs;
    if (label) nextProject.label = label;

    const filtered = store.projects.filter((p) => p.id !== id);
    filtered.push(nextProject);
    filtered.sort((a, b) => a.id.localeCompare(b.id));
    await saveStore({ workspaceDir, store: { projects: filtered } });
    res.status(200).json(nextProject);
  } catch (e) {
    next(e);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const nextProjects = store.projects.filter((p) => p.id !== id);
    await saveStore({ workspaceDir, store: { projects: nextProjects } });
    res.status(200).json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.get("/:id/summary", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const { summary } = await buildProjectSummary(project);
    res.status(200).json(summary);
  } catch (e) {
    next(e);
  }
});

router.get("/:id/config", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const { configEntries } = await buildProjectSummary(project);
    res.status(200).json(configEntries);
  } catch (e) {
    next(e);
  }
});

router.get("/:id/doctor", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const result = await runDoctor(project.projectDir);
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/install/prepare", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const body = req.body as unknown;
    if (!isPlainObject(body)) {
      res.status(400).json({ error: "bad_request", message: "body 必须是 object" });
      return;
    }
    const itemsRaw = (body as any).items as unknown;
    if (!Array.isArray(itemsRaw)) {
      res.status(400).json({ error: "bad_request", message: "items 必须是 array" });
      return;
    }
    const reqObj: InstallPrepareRequest = {
      source: readSource((body as any).source),
      items: itemsRaw.map((it) => ({
        skillId: isPlainObject(it) && typeof it.skillId === "string" ? it.skillId : "",
        version: isPlainObject(it) && typeof it.version === "string" ? it.version : undefined,
        packageName: isPlainObject(it) && typeof it.packageName === "string" ? it.packageName : undefined
      }))
    };
    const result = await prepareInstall({ projectDir: project.projectDir, req: reqObj });
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/install/apply", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const body = req.body as unknown;
    if (!isPlainObject(body)) {
      res.status(400).json({ error: "bad_request", message: "body 必须是 object" });
      return;
    }
    const itemsRaw = (body as any).items as unknown;
    if (!Array.isArray(itemsRaw)) {
      res.status(400).json({ error: "bad_request", message: "items 必须是 array" });
      return;
    }
    const resolutionsRaw = (body as any).resolutions as unknown;
    const reqObj: InstallApplyRequest = {
      source: readSource((body as any).source),
      items: itemsRaw.map((it) => ({
        skillId: isPlainObject(it) && typeof it.skillId === "string" ? it.skillId : "",
        version: isPlainObject(it) && typeof it.version === "string" ? it.version : undefined,
        packageName: isPlainObject(it) && typeof it.packageName === "string" ? it.packageName : undefined
      })),
      resolutions: Array.isArray(resolutionsRaw)
        ? resolutionsRaw
            .filter((r) => isPlainObject(r))
            .map((r) => ({
              skillId: typeof (r as any).skillId === "string" ? (r as any).skillId : "",
              action: (r as any).action
            }))
        : undefined
    };
    const result = await applyInstall({ projectDir: project.projectDir, req: reqObj });
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/upgrade/prepare", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const body = req.body as unknown;
    if (!isPlainObject(body)) {
      res.status(400).json({ error: "bad_request", message: "body 必须是 object" });
      return;
    }
    const itemsRaw = (body as any).items as unknown;
    if (!Array.isArray(itemsRaw)) {
      res.status(400).json({ error: "bad_request", message: "items 必须是 array" });
      return;
    }
    const reqObj: UpgradePrepareRequest = {
      source: readSource((body as any).source),
      items: itemsRaw.map((it) => ({
        skillId: isPlainObject(it) && typeof it.skillId === "string" ? it.skillId : "",
        toVersion: isPlainObject(it) && typeof it.toVersion === "string" ? it.toVersion : undefined
      }))
    };
    const result = await prepareUpgrade({ projectDir: project.projectDir, req: reqObj });
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/upgrade/apply", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const body = req.body as unknown;
    if (!isPlainObject(body)) {
      res.status(400).json({ error: "bad_request", message: "body 必须是 object" });
      return;
    }
    const itemsRaw = (body as any).items as unknown;
    if (!Array.isArray(itemsRaw)) {
      res.status(400).json({ error: "bad_request", message: "items 必须是 array" });
      return;
    }
    const resolutionsRaw = (body as any).resolutions as unknown;
    const reqObj: UpgradeApplyRequest = {
      source: readSource((body as any).source),
      items: itemsRaw.map((it) => ({
        skillId: isPlainObject(it) && typeof it.skillId === "string" ? it.skillId : "",
        toVersion: isPlainObject(it) && typeof it.toVersion === "string" ? it.toVersion : undefined
      })),
      resolutions: Array.isArray(resolutionsRaw)
        ? resolutionsRaw
            .filter((r) => isPlainObject(r))
            .map((r) => ({
              skillId: typeof (r as any).skillId === "string" ? (r as any).skillId : "",
              action: (r as any).action
            }))
        : undefined
    };
    const result = await applyUpgrade({ projectDir: project.projectDir, req: reqObj });
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/uninstall", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const body = req.body as unknown;
    if (!isPlainObject(body)) {
      res.status(400).json({ error: "bad_request", message: "body 必须是 object" });
      return;
    }
    const skillsRaw = (body as any).skillIds as unknown;
    if (!Array.isArray(skillsRaw)) {
      res.status(400).json({ error: "bad_request", message: "skillIds 必须是 array" });
      return;
    }
    const reqObj: UninstallRequest = {
      skillIds: skillsRaw.map((s) => (typeof s === "string" ? s : "")),
      force: Boolean((body as any).force)
    };
    const result = await applyUninstall({ projectDir: project.projectDir, req: reqObj });
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/:id/push", async (req, res, next) => {
  try {
    const workspaceDir = await loadWorkspaceDirFromCwd();
    if (!workspaceDir) {
      respondWorkspaceDirMissing(res);
      return;
    }
    const id = String(req.params.id ?? "");
    const store = await loadStore({ workspaceDir });
    const project = store.projects.find((p) => p.id === id);
    if (!project) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const body = req.body as unknown;
    if (!isPlainObject(body)) {
      res.status(400).json({ error: "bad_request", message: "body 必须是 object" });
      return;
    }
    const skillId = typeof (body as any).skillId === "string" ? (body as any).skillId : "";
    const reqObj: PushRequest = { skillId };
    const result = await applyPush({ projectDir: project.projectDir, req: reqObj });
    res.status(200).json(result);
  } catch (e) {
    next(e);
  }
});

export default router;
