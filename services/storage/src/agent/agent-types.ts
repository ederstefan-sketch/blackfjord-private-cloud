export type AgentTaskStatus =
  | "queued"
  | "running"
  | "waiting_for_approval"
  | "completed"
  | "failed"
  | "cancelled";

export type AgentAction =
  | "system.health"
  | "storage.inspect"
  | "vault.search"
  | "vault.analyze"
  | "vault.organize"
  | "vault.rename"
  | "vault.move"
  | "vault.delete"
  | "vault.share";

export type AgentAutonomy =
  | "approval"
  | "limited"
  | "full";

export interface AgentTask {
  id: string;
  ownerId: string;
  action: AgentAction;
  status: AgentTaskStatus;
  autonomy: AgentAutonomy;
  input: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  result?: Record<string, unknown>;
  error?: string;
}

export interface AgentPermission {
  action: AgentAction;
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
}
