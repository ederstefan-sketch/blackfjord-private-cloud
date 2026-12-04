import assert from "node:assert/strict";

import {
  createAgentTask,
  getAgentTask,
  listAgentTasks,
  updateAgentTaskStatus
} from "./agent-task-manager.js";

const userA = "user-a";
const userB = "user-b";

const task = createAgentTask(
  userA,
  "system.health",
  "full"
);

assert.equal(task.status, "queued");
console.log("1. Aufgabe erstellen: OK");

const loaded = getAgentTask(userA, task.id);

assert.equal(loaded?.id, task.id);
console.log("2. Aufgabe laden: OK");

assert.equal(getAgentTask(userB, task.id), null);
console.log("3. Fremde Aufgaben bleiben verborgen: OK");

const running = updateAgentTaskStatus(
  userA,
  task.id,
  "running"
);

assert.equal(running.status, "running");
console.log("4. Aufgabe starten: OK");

const completed = updateAgentTaskStatus(
  userA,
  task.id,
  "completed",
  { status: "healthy" }
);

assert.equal(completed.status, "completed");
assert.equal(completed.result?.status, "healthy");
console.log("5. Ergebnis speichern: OK");

assert.equal(listAgentTasks(userA).length, 1);
assert.equal(listAgentTasks(userB).length, 0);
console.log("6. Aufgaben nach Benutzer trennen: OK");

assert.throws(
  () => updateAgentTaskStatus(userA, task.id, "running"),
  /Invalid task transition/
);

console.log("7. Ungültige Statusänderung verhindern: OK");

console.log("----------------------------------------");
console.log("ALLE 7 AGENT-TASK-TESTS ERFOLGREICH");
