import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { config } from "./config.js";
import { initializeStorage } from "./volume-manager.js";
import { storeObject, readObject, deleteObject } from "./storage-service.js";

function isAuthorized(request: http.IncomingMessage): boolean {
  const header = request.headers.authorization ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return false;

  const supplied = Buffer.from(match[1]);
  const expected = Buffer.from(config.apiToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function json(response: http.ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

async function start(): Promise<void> {
  await initializeStorage();

  const server = http.createServer(async (request, response) => {
    try {
      if (!isAuthorized(request)) {
        json(response, 401, { error: "Unauthorized" });
        return;
      }

      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

      if (request.method === "GET" && url.pathname === "/health") {
        json(response, 200, { status: "ok" });
        return;
      }

      if (request.method === "POST" && url.pathname === "/objects") {
        const result = await storeObject(request);
        json(response, 201, result);
        return;
      }

      const match = /^\\/objects\\/([0-9a-f-]{36})$/i.exec(url.pathname);
      if (!match) {
        json(response, 404, { error: "Not found" });
        return;
      }

      const id = match[1];

      if (request.method === "GET") {
        const object = await readObject(id);
        response.writeHead(200, {
          "Content-Type": "application/octet-stream",
          "Content-Length": object.size,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff"
        });
        await pipeline(object.stream, response);
        return;
      }

      if (request.method === "DELETE") {
        await deleteObject(id);
        json(response, 200, { deleted: true });
        return;
      }

      json(response, 405, { error: "Method not allowed" });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        json(response, 404, { error: "Object not found" });
        return;
      }
      if (error instanceof Error && error.message === "Upload limit exceeded") {
        json(response, 413, { error: "Upload too large" });
        return;
      }
      console.error("Storage request failed:", error);
      if (!response.headersSent) json(response, 500, { error: "Storage operation failed" });
      else response.destroy();
    }
  });

  server.listen(config.port, config.host, () => {
    console.log(`Storage API listening on http://${config.host}:${config.port}`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((error) => {
  console.error("Storage API startup failed:", error);
  process.exitCode = 1;
});
