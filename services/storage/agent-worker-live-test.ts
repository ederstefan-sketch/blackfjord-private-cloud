import assert from "node:assert/strict";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

import {
  createStoredAgentTask,
  deleteStoredAgentTask
} from "./src/agent/agent-task-store.js";

import {
  runStoredAgentTask
} from "./src/agent/agent-worker.js";

dotenv.config({ path: ".env" });

async function run() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const email = process.env.TEST_EMAIL;
  const password = process.env.TEST_PASSWORD;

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
  let accessToken: string | null = null;
  const taskIds: string[] = [];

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

    const healthTask = await createStoredAgentTask(
      ownerId,
      "system.health",
      "full",
      accessToken,
      { source: "worker-live-test" }
    );

    taskIds.push(healthTask.id);

    const healthResult = await runStoredAgentTask(
      ownerId,
      healthTask.id,
      accessToken
    );

    assert.equal(healthResult.status, "completed");
    assert.equal(healthResult.result?.status, "healthy");
    console.log("2. Systemprüfung durch Worker: OK");

    const storageTask = await createStoredAgentTask(
      ownerId,
      "storage.inspect",
      "full",
      accessToken,
      { source: "worker-live-test" }
    );

    taskIds.push(storageTask.id);

    const storageResult = await runStoredAgentTask(
      ownerId,
      storageTask.id,
      accessToken
    );

    assert.equal(storageResult.status, "completed");
    assert.equal(typeof storageResult.result?.objectCount, "number");
    assert.equal(typeof storageResult.result?.encryptedBytes, "number");
    console.log("3. Speicherprüfung durch Worker: OK");

    assert.ok(healthResult.result?.volume);
    assert.ok(storageResult.result?.volume);
    console.log("4. Volume-Informationen ermittelt: OK");

    console.log("5. Ergebnisse in Supabase gespeichert: OK");
  } finally {
    if (ownerId && accessToken) {
      for (const taskId of taskIds) {
        await deleteStoredAgentTask(ownerId, taskId, accessToken)
          .catch(error => console.error("Testbereinigung fehlgeschlagen:", error));
      }
    }

    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("AGENT-WORKER-TEST FEHLGESCHLAGEN:", error.message ?? error);
  process.exitCode = 1;
});
