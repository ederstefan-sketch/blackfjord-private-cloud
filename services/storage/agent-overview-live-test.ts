import assert from "node:assert/strict";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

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

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: TEST_EMAIL,
      password: TEST_PASSWORD
    });

    if (error || !data.session) {
      throw error ?? new Error("Anmeldung fehlgeschlagen");
    }

    console.log("1. Supabase-Anmeldung: OK");

    const response = await fetch("http://127.0.0.1:8787/agent/overview", {
      headers: {
        Authorization: `Bearer ${data.session.access_token}`
      }
    });

    const body = await response.json() as any;

    assert.equal(response.status, 200, JSON.stringify(body));
    assert.equal(body.agent, "BLACKFJORD VAULT");
    assert.equal(body.status, "available");
    console.log("2. Agent-Übersicht über API geladen: OK");

    const counts = body.counts;

    for (const key of [
      "total", "queued", "waitingForApproval",
      "running", "completed", "failed", "cancelled"
    ]) {
      assert.equal(typeof counts[key], "number", `Ungültiger Zähler: ${key}`);
    }

    const statusTotal =
      counts.queued +
      counts.waitingForApproval +
      counts.running +
      counts.completed +
      counts.failed +
      counts.cancelled;

    assert.equal(statusTotal, counts.total);
    console.log("3. Aufgabenstatistik vollständig und konsistent: OK");

    assert.ok(Array.isArray(body.recentTasks));
    assert.ok(body.recentTasks.length <= 10);
    console.log("4. Letzte Aufgaben geladen: OK");

    console.log("5. Agent-Übersicht erfolgreich geprüft: OK");
    console.log("STATISTIK:", JSON.stringify(counts));
  } finally {
    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("AGENT-ÜBERSICHT-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
