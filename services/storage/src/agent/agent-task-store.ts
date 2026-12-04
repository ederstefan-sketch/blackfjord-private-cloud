import { createClient } from "@supabase/supabase-js";
import { config } from "../config.js";
import { webSocketTransport } from "../ws-transport.js";

import type {
  AgentAction,
  AgentAutonomy,
  AgentTask,
  AgentTaskStatus
} from "./agent-types.js";

function getClient(accessToken: string) {
  if (!accessToken.trim()) {
    throw new Error("Access token is required");
  }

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

function mapTask(row: any): AgentTask {
  return {
    id: row.id,
    ownerId: row.owner_id,
    action: row.action,
    status: row.status,
    autonomy: row.autonomy,
    input: row.input,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.result !== null ? { result: row.result } : {}),
    ...(row.error !== null ? { error: row.error } : {})
  };
}

export async function createStoredAgentTask(
  ownerId: string,
  action: AgentAction,
  autonomy: AgentAutonomy,
  accessToken: string,
  input: Record<string, unknown> = {}
): Promise<AgentTask> {
  const { checkAgentPermission } = await import("./agent-permissions.js");
  const permission = checkAgentPermission(action, autonomy);

  if (!permission.allowed) {
    throw new Error("Agent action is not permitted");
  }

  const client = getClient(accessToken);

  const { data, error } = await client
    .from("agent_tasks")
    .insert({
      owner_id: ownerId,
      action,
      autonomy,
      status: permission.requiresApproval
        ? "waiting_for_approval"
        : "queued",
      input
    })
    .select("*")
    .single();

  if (error) throw new Error(`Could not create agent task: ${error.message}`);

  return mapTask(data);
}

export async function getStoredAgentTask(
  ownerId: string,
  taskId: string,
  accessToken: string
): Promise<AgentTask | null> {
  const client = getClient(accessToken);

  const { data, error } = await client
    .from("agent_tasks")
    .select("*")
    .eq("owner_id", ownerId)
    .eq("id", taskId)
    .maybeSingle();

  if (error) throw new Error(`Could not load agent task: ${error.message}`);

  return data ? mapTask(data) : null;
}

export async function listStoredAgentTasks(
  ownerId: string,
  accessToken: string
): Promise<AgentTask[]> {
  const client = getClient(accessToken);

  const { data, error } = await client
    .from("agent_tasks")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not list agent tasks: ${error.message}`);

  return (data ?? []).map(mapTask);
}

const allowedTransitions: Record<AgentTaskStatus, AgentTaskStatus[]> = {
  queued: ["running", "cancelled"],
  running: ["completed", "failed", "cancelled"],
  waiting_for_approval: ["queued", "cancelled"],
  completed: [],
  failed: [],
  cancelled: []
};

export async function updateStoredAgentTaskStatus(
  ownerId: string,
  taskId: string,
  status: AgentTaskStatus,
  accessToken: string,
  result?: Record<string, unknown>,
  errorMessage?: string
): Promise<AgentTask> {
  const client = getClient(accessToken);

  const current = await getStoredAgentTask(ownerId, taskId, accessToken);

  if (!current) throw new Error("Task not found");

  if (!allowedTransitions[current.status].includes(status)) {
    throw new Error(
      `Invalid task transition: ${current.status} -> ${status}`
    );
  }

  const updates: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString()
  };

  if (result !== undefined) updates.result = result;
  if (errorMessage !== undefined) updates.error = errorMessage;

  const { data, error } = await client
    .from("agent_tasks")
    .update(updates)
    .eq("owner_id", ownerId)
    .eq("id", taskId)
    .eq("status", current.status)
    .select("*")
    .maybeSingle();

  if (error) throw new Error(`Could not update agent task: ${error.message}`);
  if (!data) throw new Error("Task changed concurrently or was not found");

  return mapTask(data);
}

export async function deleteStoredAgentTask(
  ownerId: string,
  taskId: string,
  accessToken: string
): Promise<void> {
  const client = getClient(accessToken);

  const { error } = await client
    .from("agent_tasks")
    .delete()
    .eq("owner_id", ownerId)
    .eq("id", taskId);

  if (error) throw new Error(`Could not delete agent task: ${error.message}`);
}
