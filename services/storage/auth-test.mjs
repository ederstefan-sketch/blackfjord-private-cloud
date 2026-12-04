import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_PUBLISHABLE_KEY,
  {
    realtime: { transport: WebSocket },
    auth: { persistSession: false, autoRefreshToken: false }
  }
);

let objectId;
let token;

try {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error || !data.session) throw error ?? new Error("Keine Session");

  token = data.session.access_token;
  console.log("1. Supabase-Anmeldung: OK");

  const headers = { Authorization: `Bearer ${token}` };

  const upload = await fetch("http://127.0.0.1:8787/objects", {
    method: "POST",
    headers,
    body: "BLACKFJORD AUTH TEST - NOT ENCRYPTED"
  });

  if (!upload.ok) throw new Error(`Upload: ${upload.status} ${await upload.text()}`);

  const stored = await upload.json();
  objectId = stored.id;
  console.log("2. Datei speichern: OK");

  const download = await fetch(
    `http://127.0.0.1:8787/objects/${objectId}`,
    { headers }
  );

  const content = await download.text();
  if (!download.ok || content !== "BLACKFJORD AUTH TEST - NOT ENCRYPTED") {
    throw new Error("Download oder Inhaltsprüfung fehlgeschlagen");
  }

  console.log("3. Datei abrufen: OK");

} finally {
  if (objectId && token) {
    const deletion = await fetch(
      `http://127.0.0.1:8787/objects/${objectId}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
    );

    if (!deletion.ok) throw new Error(`Löschen fehlgeschlagen: ${deletion.status}`);
    console.log("4. Testdatei löschen: OK");
  }

  await supabase.auth.signOut();
}
