import http from "node:http";
import { webSocketTransport } from "./ws-transport.js";
import { createClient } from "@supabase/supabase-js";
import { pipeline } from "node:stream/promises";
import { config } from "./config.js";
import { initializeStorage } from "./volume-manager.js";
import { storeObject, readObject, deleteObject } from "./storage-service.js";
import { runStoredAgentTask } from "./agent/agent-worker.js";
import {
  listStoredAgentTasks,
  getStoredAgentTask,
  updateStoredAgentTaskStatus
} from "./agent/agent-task-store.js";

const authClient = createClient(config.supabaseUrl, config.supabasePublishableKey, {
  realtime: { transport: webSocketTransport },
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});

function json(response: http.ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

function getToken(request: http.IncomingMessage): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.authorization ?? "");
  return match?.[1] ?? null;
}

async function authenticate(request: http.IncomingMessage) {
  const token = getToken(request);
  if (!token) return null;

  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) return null;

  const supabase = createClient(config.supabaseUrl, config.supabasePublishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    realtime: { transport: webSocketTransport },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  return { user: data.user, supabase };
}

async function start(): Promise<void> {
  await initializeStorage();

  const server = http.createServer(async (request, response) => {
    try {
      const origin = request.headers.origin;
      const allowedOrigin = "https://vault.blackfjord.at";

      if (origin === allowedOrigin) {
        response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
        response.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
        response.setHeader("Access-Control-Max-Age", "600");
        response.setHeader("Vary", "Origin");
      }

      if (request.method === "OPTIONS") {
        if (origin !== allowedOrigin) {
          response.writeHead(403);
          response.end();
          return;
        }
        response.writeHead(204);
        response.end();
        return;
      }

      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);

      if (request.method === "GET" && url.pathname === "/health") {
        json(response, 200, { status: "ok" });
        return;
      }

      const session = await authenticate(request);
      if (!session) {
        json(response, 401, { error: "Authentication required" });
        return;
      }

      const { user, supabase } = session;

      const agentMatch = /^\/agent\/tasks\/([0-9a-f-]{36})\/run$/i.exec(url.pathname);

      if (request.method === "POST" && agentMatch) {
        try {
          const task = await runStoredAgentTask(
            user.id,
            agentMatch[1],
            getToken(request)!
          );

          json(response, 200, {
            id: task.id,
            action: task.action,
            status: task.status,
            result: task.result ?? null
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "";

          if (
            message === "Agent task not found" ||
            message === "Only queued tasks can be executed" ||
            message === "Agent permission denied or approval required" ||
            message === "Agent action is not implemented by this worker"
          ) {
            json(response, 409, { error: message });
          } else {
            console.error("Agent task execution failed:", error);
            json(response, 500, { error: "Agent task execution failed" });
          }
        }
        return;
      }

      if (request.method === "GET" && url.pathname === "/agent/overview") {
        const tasks = await listStoredAgentTasks(user.id, getToken(request)!);

        const counts = {
          total: tasks.length,
          queued: tasks.filter(task => task.status === "queued").length,
          waitingForApproval: tasks.filter(task => task.status === "waiting_for_approval").length,
          running: tasks.filter(task => task.status === "running").length,
          completed: tasks.filter(task => task.status === "completed").length,
          failed: tasks.filter(task => task.status === "failed").length,
          cancelled: tasks.filter(task => task.status === "cancelled").length
        };

        json(response, 200, {
          agent: "BLACKFJORD VAULT",
          status: "available",
          counts,
          recentTasks: tasks.slice(0, 10)
        });
        return;
      }

      if (request.method === "GET" && url.pathname === "/agent/tasks") {
        const tasks = await listStoredAgentTasks(user.id, getToken(request)!);
        json(response, 200, { tasks });
        return;
      }

      const approvalMatch = /^\/agent\/tasks\/([0-9a-f-]{36})\/approve$/i.exec(url.pathname);

      if (request.method === "POST" && approvalMatch) {
        const taskId = approvalMatch[1];
        const task = await getStoredAgentTask(user.id, taskId, getToken(request)!);

        if (!task) {
          json(response, 404, { error: "Agent task not found" });
          return;
        }

        if (task.status !== "waiting_for_approval") {
          json(response, 409, { error: "Task is not waiting for approval" });
          return;
        }

        const approved = await updateStoredAgentTaskStatus(
          user.id,
          taskId,
          "queued",
          getToken(request)!
        );

        json(response, 200, {
          id: approved.id,
          status: approved.status,
          approved: true
        });
        return;
      }

      const cancelMatch = /^\/agent\/tasks\/([0-9a-f-]{36})\/cancel$/i.exec(url.pathname);

      if (request.method === "POST" && cancelMatch) {
        const taskId = cancelMatch[1];
        const task = await getStoredAgentTask(user.id, taskId, getToken(request)!);

        if (!task) {
          json(response, 404, { error: "Agent task not found" });
          return;
        }

        if (task.status !== "waiting_for_approval" && task.status !== "queued") {
          json(response, 409, { error: "Task cannot be cancelled in its current state" });
          return;
        }

        const cancelled = await updateStoredAgentTaskStatus(
          user.id,
          taskId,
          "cancelled",
          getToken(request)!
        );

        json(response, 200, {
          id: cancelled.id,
          status: cancelled.status,
          cancelled: true
        });
        return;
      }

      if (request.method === "POST" && url.pathname === "/objects") {
        const stored = await storeObject(request);
        const { error } = await supabase.from("storage_objects").insert({
          owner_id: user.id,
          object_key: stored.id,
          byte_size: stored.size,
          sha256_hex: stored.sha256
        });

        if (error) {
          await deleteObject(stored.id).catch(() => undefined);
          console.error("Metadata registration failed:", error.message);
          json(response, 500, { error: "Could not register stored object" });
          return;
        }

        json(response, 201, { id: stored.id, size: stored.size, sha256: stored.sha256 });
        return;
      }

      const match = /^\/objects\/([0-9a-f-]{36})$/i.exec(url.pathname);
      if (!match) {
        json(response, 404, { error: "Not found" });
        return;
      }

      const id = match[1];
      const { data: record, error: lookupError } = await supabase
        .from("storage_objects")
        .select("object_key, byte_size")
        .eq("object_key", id)
        .maybeSingle();

      if (lookupError) {
        console.error("Metadata lookup failed:", lookupError.message);
        json(response, 500, { error: "Could not check object access" });
        return;
      }

      if (!record) {
        json(response, 404, { error: "Object not found" });
        return;
      }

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
        const { error } = await supabase.from("storage_objects").delete().eq("object_key", id);
        if (error) {
          console.error("Metadata deletion failed:", error.message);
          json(response, 500, { error: "Could not delete object record" });
          return;
        }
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
