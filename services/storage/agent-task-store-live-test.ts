import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

import {
  createStoredAgentTask,
  getStoredAgentTask,
  listStoredAgentTasks,
  updateStoredAgentTaskStatus,
  deleteStoredAgentTask
} from "./src/agent/agent-task-store.js";

dotenv.config({ path: "services/storage/.env" });

async function run(): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const email = process.env.TEST_EMAIL;
  const password = process.env.TEST_PASSWORD;

  if (!url || !key || !email || !password) {
    throw new Error("Supabase-Testkonfiguration fehlt");
  }

  const supabase = createClient(url, key, {
    realtime: { transport: WebSocket }
  });

  let taskId: string | null = null;
  let accessToken: string | null = null;
  let ownerId: string | null = null;

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data.user || !data.session) {
      throw error ?? new Error("Anmeldung fehlgeschlagen");
    }

    ownerId = data.user.id;
    accessToken = data.session.access_token;

    console.log("1. Supabase-Anmeldung: OK");

    const task = await createStoredAgentTask(
      ownerId,
      "system.health",
      "full",
      accessToken,
      { source: "live-test" }
    );

    taskId = task.id;

    if (task.status !== "queued") {
      throw new Error("Falscher Startstatus");
    }

    console.log("2. Agent-Aufgabe dauerhaft gespeichert: OK");

    const loaded = await getStoredAgentTask(
      ownerId,
      task.id,
      accessToken
    );

    if (!loaded || loaded.id !== task.id) {
      throw new Error("Aufgabe konnte nicht geladen werden");
    }

    console.log("3. Aufgabe aus Supabase geladen: OK");

    const otherUser = await getStoredAgentTask(
      "00000000-0000-0000-0000-000000000000",
      task.id,
      accessToken
    );

    if (otherUser !== null) {
      throw new Error("Fremde Aufgabe wurde sichtbar");
    }

    console.log("4. Fremde Aufgaben bleiben verborgen: OK");

    const running = await updateStoredAgentTaskStatus(
      ownerId,
      task.id,
      "running",
      accessToken
    );

    if (running.status !== "running") {
      throw new Error("Aufgabe konnte nicht gestartet werden");
    }

    console.log("5. Aufgabe gestartet: OK");

    const completed = await updateStoredAgentTaskStatus(
      ownerId,
      task.id,
      "completed",
      accessToken,
      { healthy: true }
    );

    if (
      completed.status !== "completed" ||
      completed.result?.healthy !== true
    ) {
      throw new Error("Ergebnis wurde nicht gespeichert");
    }

    console.log("6. Ergebnis dauerhaft gespeichert: OK");

    const listed = await listStoredAgentTasks(ownerId, accessToken);

    if (!listed.some(item => item.id === task.id)) {
      throw new Error("Aufgabe fehlt in der Aufgabenliste");
    }

    console.log("7. Aufgabenliste geladen: OK");

    await deleteStoredAgentTask(ownerId, task.id, accessToken);
    taskId = null;

    console.log("8. Testaufgabe gelöscht: OK");
    console.log("----------------------------------------");
    console.log("ALLE 8 SUPABASE-AGENT-TESTS ERFOLGREICH");
  } finally {
    if (taskId && ownerId && accessToken) {
      await deleteStoredAgentTask(ownerId, taskId, accessToken).catch(() => {});
    }

    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("AGENT-SUPABASE-TEST FEHLGESCHLAGEN:", error.message ?? error);
  process.exitCode = 1;
});
