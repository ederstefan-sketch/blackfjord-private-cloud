import assert from "node:assert/strict";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

import {
  createStoredAgentTask,
  getStoredAgentTask,
  deleteStoredAgentTask
} from "./src/agent/agent-task-store.js";

dotenv.config({ path: ".env" });

async function run() {
  const url = process.env.SUPABASE_URL!;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
  const email = process.env.TEST_EMAIL!;
  const password = process.env.TEST_PASSWORD!;

  if (!url || !key || !email || !password) {
    throw new Error("Supabase-Testkonfiguration fehlt");
  }

  const supabase = createClient(url, key, {
    realtime: { transport: WebSocket },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });

  let ownerId: string | null = null;
  let token: string | null = null;
  let taskId: string | null = null;

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data.user || !data.session) {
      throw error ?? new Error("Anmeldung fehlgeschlagen");
    }

    ownerId = data.user.id;
    token = data.session.access_token;
    console.log("1. Supabase-Anmeldung: OK");

    const task = await createStoredAgentTask(
      ownerId,
      "system.health",
      "full",
      token,
      { source: "agent-api-live-test" }
    );

    taskId = task.id;
    console.log("2. Testaufgabe angelegt: OK");

    const response = await fetch(
      `http://127.0.0.1:8787/agent/tasks/${task.id}/run`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        }
      }
    );

    const responseText = await response.text();
    let result: any;

    try {
      result = JSON.parse(responseText);
    } catch {
      throw new Error(`Ungültige API-Antwort: ${responseText}`);
    }

    assert.equal(response.status, 200, JSON.stringify(result));
    assert.equal(result.id, task.id);
    assert.equal(result.status, "completed");
    assert.equal(result.result?.status, "healthy");
    console.log("3. Agent über HTTP ausgeführt: OK");

    const stored = await getStoredAgentTask(ownerId, task.id, token);

    assert.ok(stored);
    assert.equal(stored.status, "completed");
    assert.equal(stored.result?.status, "healthy");
    console.log("4. Ergebnis dauerhaft in Supabase gespeichert: OK");

    console.log("5. API-Antwort und gespeichertes Ergebnis stimmen überein: OK");
  } finally {
    if (ownerId && token && taskId) {
      await deleteStoredAgentTask(ownerId, taskId, token)
        .catch(error => console.error("Bereinigung fehlgeschlagen:", error));
    }

    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("AGENT-API-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
