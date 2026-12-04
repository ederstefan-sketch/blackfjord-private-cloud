import assert from "node:assert/strict";

import { checkAgentPermission } from "./agent-permissions.js";

const read = checkAgentPermission("system.health", "full");
assert.equal(read.allowed, true);
assert.equal(read.requiresApproval, false);
console.log("1. Systemstatus selbstständig prüfen: OK");

const organize = checkAgentPermission("vault.organize", "full");
assert.equal(organize.allowed, true);
assert.equal(organize.requiresApproval, false);
console.log("2. Organisieren im Autonomiemodus: OK");

const approval = checkAgentPermission("vault.organize", "approval");
assert.equal(approval.requiresApproval, true);
console.log("3. Organisieren mit Freigabe: OK");

const deletion = checkAgentPermission("vault.delete", "full");
assert.equal(deletion.allowed, true);
assert.equal(deletion.requiresApproval, true);
console.log("4. Löschen benötigt immer Freigabe: OK");

const sharing = checkAgentPermission("vault.share", "full");
assert.equal(sharing.requiresApproval, true);
console.log("5. Teilen benötigt immer Freigabe: OK");

console.log("----------------------------------------");
console.log("ALLE 5 AGENT-BERECHTIGUNGSTESTS ERFOLGREICH");
