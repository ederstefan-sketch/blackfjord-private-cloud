import type {
  AgentAction,
  AgentAutonomy,
  AgentPermission
} from "./agent-types.js";

const readOnlyActions: AgentAction[] = [
  "system.health",
  "storage.inspect",
  "vault.search",
  "vault.analyze"
];

const reversibleActions: AgentAction[] = [
  "vault.organize",
  "vault.rename",
  "vault.move"
];

const sensitiveActions: AgentAction[] = [
  "vault.delete",
  "vault.share"
];

export function checkAgentPermission(
  action: AgentAction,
  autonomy: AgentAutonomy
): AgentPermission {
  if (readOnlyActions.includes(action)) {
    return {
      action,
      allowed: true,
      requiresApproval: false,
      reason: "Read-only action"
    };
  }

  if (reversibleActions.includes(action)) {
    if (autonomy === "approval") {
      return {
        action,
        allowed: true,
        requiresApproval: true,
        reason: "User approval required"
      };
    }

    return {
      action,
      allowed: true,
      requiresApproval: false,
      reason: "Allowed within configured autonomy"
    };
  }

  if (sensitiveActions.includes(action)) {
    return {
      action,
      allowed: true,
      requiresApproval: true,
      reason: "Sensitive action always requires explicit approval"
    };
  }

  return {
    action,
    allowed: false,
    requiresApproval: true,
    reason: "Unknown or unsupported action"
  };
}
