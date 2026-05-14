export function getProjectType(projectDir: string): "Git" | "Local" {
  return /^(https?:\/\/|git@|git:\/\/)/.test(projectDir) ? "Git" : "Local";
}
