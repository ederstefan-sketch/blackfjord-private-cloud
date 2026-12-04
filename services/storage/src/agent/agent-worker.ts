import { access, constants, statfs } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

import { config } from "../config.js";
import { webSocketTransport } from "../ws-transport.js";

import { checkAgentPermission } from "./agent-permissions.js";
import {
  getStoredAgentTask,
  updateStoredAgentTaskStatus
} from "./agent-task-store.js";

import type { AgentTask } from "./agent-types.js";

function getSupabaseClient(accessToken: string) {
  return createClient(
    config.supabaseUrl,
    config.supabasePublishableKey,
    {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      },
      realtime: { transport: webSocketTransport },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    }
  );
}

async function inspectVolume() {
  await access(config.storageRoot, constants.R_OK | constants.W_OK);

  const volume = await statfs(config.storageRoot);

  return {
    totalBytes: volume.blocks * volume.bsize,
    freeBytes: volume.bavail * volume.bsize
  };
}

async function executeHealthCheck() {
  const volume = await inspectVolume();

  return {
    status: "healthy",
    checks: {
      storageDirectory: "accessible",
      storageVolume: "accessible"
    },
    volume
  };
}

async function executeStorageInspection(
  ownerId: string,
  accessToken: string
) {
  const client = getSupabaseClient(accessToken);

  const { data, error } = await client
    .from("storage_objects")
    .select("byte_size")
    .eq("owner_id", ownerId);

  if (error) {
    throw new Error(`Storage metadata inspection failed: ${error.message}`);
  }

  const objects = data ?? [];
  const encryptedBytes = objects.reduce(
    (total, object) => total + Number(object.byte_size),
    0
  );

  const volume = await inspectVolume();

  return {
    objectCount: objects.length,
    encryptedBytes,
    volume
  };
}

export async function runStoredAgentTask(
  ownerId: string,
  taskId: string,
  accessToken: string
): Promise<AgentTask> {
  const task = await getStoredAgentTask(ownerId, taskId, accessToken);

  if (!task) {
    throw new Error("Agent task not found");
  }

  if (task.status !== "queued") {
    throw new Error("Only queued tasks can be executed");
  }

  const permission = checkAgentPermission(task.action, task.autonomy);

  if (!permission.allowed || permission.requiresApproval) {
    throw new Error("Agent permission denied or approval required");
  }

  if (
    task.action !== "system.health" &&
    task.action !== "storage.inspect"
  ) {
    throw new Error("Agent action is not implemented by this worker");
  }

  await updateStoredAgentTaskStatus(
    ownerId,
    taskId,
    "running",
    accessToken
  );

  try {
    const result =
      task.action === "system.health"
        ? await executeHealthCheck()
        : await executeStorageInspection(ownerId, accessToken);

    return await updateStoredAgentTaskStatus(
      ownerId,
      taskId,
      "completed",
      accessToken,
      result
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown agent error";

    await updateStoredAgentTaskStatus(
      ownerId,
      taskId,
      "failed",
      accessToken,
      undefined,
      message
    );

    throw error;
  }
}
