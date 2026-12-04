import { randomUUID } from "node:crypto";

import { checkAgentPermission } from "./agent-permissions.js";

import type {
  AgentAction,
  AgentAutonomy,
  AgentTask,
  AgentTaskStatus
} from "./agent-types.js";

const tasks = new Map<string, AgentTask>();

export function createAgentTask(
  ownerId: string,
  action: AgentAction,
  autonomy: AgentAutonomy,
  input: Record<string, unknown> = {}
): AgentTask {
  if (!ownerId.trim()) {
    throw new Error("Owner ID is required");
  }

  const permission = checkAgentPermission(action, autonomy);

  if (!permission.allowed) {
    throw new Error("Agent action is not permitted");
  }

  const now = new Date().toISOString();

  const task: AgentTask = {
    id: randomUUID(),
    ownerId,
    action,
    status: permission.requiresApproval
      ? "waiting_for_approval"
      : "queued",
    autonomy,
    input,
    createdAt: now,
    updatedAt: now
  };

  tasks.set(task.id, task);

  return { ...task };
}

export function getAgentTask(
  ownerId: string,
  taskId: string
): AgentTask | null {
  const task = tasks.get(taskId);

  if (!task || task.ownerId !== ownerId) {
    return null;
  }

  return { ...task };
}

export function listAgentTasks(
  ownerId: string
): AgentTask[] {
  return Array.from(tasks.values())
    .filter(task => task.ownerId === ownerId)
    .map(task => ({ ...task }));
}

export function updateAgentTaskStatus(
  ownerId: string,
  taskId: string,
  status: AgentTaskStatus,
  result?: Record<string, unknown>
): AgentTask {
  const task = tasks.get(taskId);

  if (!task || task.ownerId !== ownerId) {
    throw new Error("Task not found");
  }

  const allowedTransitions: Record<AgentTaskStatus, AgentTaskStatus[]> = {
    queued: ["running", "cancelled"],
    running: ["completed", "failed", "cancelled"],
    waiting_for_approval: ["queued", "cancelled"],
    completed: [],
    failed: [],
    cancelled: []
  };

  if (!allowedTransitions[task.status].includes(status)) {
    throw new Error(
      `Invalid task transition: ${task.status} -> ${status}`
    );
  }

  const updated: AgentTask = {
    ...task,
    status,
    updatedAt: new Date().toISOString(),
    ...(result !== undefined ? { result } : {})
  };

  tasks.set(taskId, updated);

  return { ...updated };
}
