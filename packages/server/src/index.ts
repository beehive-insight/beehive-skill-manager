import http from "node:http";
import { pathToFileURL } from "node:url";

import "./develop-env.js";
import { createApp } from "./app.js";

export function startServer(params?: { host?: string; port?: number }): http.Server {
  const host = params?.host ?? "127.0.0.1";
  const port = params?.port ?? 7711;

  const app = createApp();
  const server = app.listen(port, host);
  console.log(`Server is running on http://${host}:${port}`);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).toString()) {
  startServer();
}
