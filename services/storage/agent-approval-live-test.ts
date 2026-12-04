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
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TEST_EMAIL, TEST_PASSWORD } = process.env;

  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !TEST_EMAIL || !TEST_PASSWORD) {
    throw new Error("Supabase-Testkonfiguration fehlt");
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    realtime: { transport: WebSocket },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });

  let ownerId: string | null = null;
  let token: string | null = null;
  const taskIds: string[] = [];

  async function api(path: string) {
    const response = await fetch(`http://127.0.0.1:8787${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });

    const body = await response.json() as any;
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${JSON.stringify(body)}`);
    }
    return body;
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: TEST_EMAIL,
      password: TEST_PASSWORD
    });

    if (error || !data.user || !data.session) {
      throw error ?? new Error("Anmeldung fehlgeschlagen");
    }

    ownerId = data.user.id;
    token = data.session.access_token;
    console.log("1. Supabase-Anmeldung: OK");

    const approvalTask = await createStoredAgentTask(
      ownerId, "vault.rename", "approval", token,
      { source: "approval-live-test" }
    );
    taskIds.push(approvalTask.id);

    assert.equal(approvalTask.status, "waiting_for_approval");
    console.log("2. Aufgabe wartet auf Freigabe: OK");

    const listResponse = await fetch("http://127.0.0.1:8787/agent/tasks", {
      headers: { Authorization: `Bearer ${token}` }
    });
    const listBody = await listResponse.json() as any;

    assert.equal(listResponse.status, 200);
    assert.ok(listBody.tasks.some((task: any) => task.id === approvalTask.id));
    console.log("3. Aufgabenliste über API geladen: OK");

    const approved = await api(`/agent/tasks/${approvalTask.id}/approve`);
    assert.equal(approved.status, "queued");
    assert.equal(approved.approved, true);

    const approvedStored = await getStoredAgentTask(ownerId, approvalTask.id, token);
    assert.equal(approvedStored?.status, "queued");
    console.log("4. Freigabe über API dauerhaft gespeichert: OK");

    const cancelTask = await createStoredAgentTask(
      ownerId, "vault.delete", "full", token,
      { source: "approval-live-test" }
    );
    taskIds.push(cancelTask.id);

    assert.equal(cancelTask.status, "waiting_for_approval");
    const cancelled = await api(`/agent/tasks/${cancelTask.id}/cancel`);
    assert.equal(cancelled.status, "cancelled");
    assert.equal(cancelled.cancelled, true);

    const cancelledStored = await getStoredAgentTask(ownerId, cancelTask.id, token);
    assert.equal(cancelledStored?.status, "cancelled");
    console.log("5. Abbruch über API dauerhaft gespeichert: OK");

    console.log("ALLE AGENT-FREIGABE-TESTS ERFOLGREICH");
  } finally {
    if (ownerId && token) {
      for (const id of taskIds) {
        await deleteStoredAgentTask(ownerId, id, token)
          .catch(error => console.error("Bereinigung fehlgeschlagen:", error));
      }
    }
    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("FREIGABE-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
