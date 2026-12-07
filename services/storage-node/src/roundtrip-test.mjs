import fs from "node:fs/promises";
import crypto from "node:crypto";

const env = await fs.readFile("apps/web/.env.local", "utf8");
const getEnv = name => {
  const line = env.split(/\r?\n/).find(x => x.trim().startsWith(name + "="));
  if (!line) throw new Error(`${name} fehlt`);
  return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
};

const url = getEnv("VITE_SUPABASE_URL");
const key = getEnv("VITE_SUPABASE_PUBLISHABLE_KEY");

const email = process.env.BF_EMAIL;
const password = process.env.BF_PASSWORD;
if (!email || !password) throw new Error("Anmeldedaten fehlen");

let objectId = null;

try {
  console.log("1. Supabase-Anmeldung ...");
  const login = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ email, password })
  });

  if (!login.ok) throw new Error("Anmeldung fehlgeschlagen");
  const session = await login.json();
  const token = session.access_token;
  if (!token) throw new Error("Kein Zugriffstoken erhalten");
  console.log("   Anmeldung: OK");

  const payload = Buffer.from(
    "BLACKFJORD VAULT – synthetische Testdaten – " + crypto.randomUUID()
  );
  const expectedHash = crypto.createHash("sha256").update(payload).digest("hex");

  console.log("2. Testdatei hochladen ...");
  const upload = await fetch("http://127.0.0.1:8790/objects", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: payload
  });

  if (!upload.ok) throw new Error(`Upload fehlgeschlagen: HTTP ${upload.status}`);
  const uploaded = await upload.json();
  objectId = uploaded.id;

  if (uploaded.sha256 !== expectedHash) throw new Error("Upload-Hash stimmt nicht");
  console.log("   Upload und Datenbankeintrag: OK");

  console.log("3. Testdatei herunterladen ...");
  const download = await fetch(`http://127.0.0.1:8790/objects/${objectId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!download.ok) throw new Error(`Download fehlgeschlagen: HTTP ${download.status}`);
  const received = Buffer.from(await download.arrayBuffer());
  const receivedHash = crypto.createHash("sha256").update(received).digest("hex");

  if (receivedHash !== expectedHash) throw new Error("Download-Hash stimmt nicht");
  console.log("   Download und Datenvergleich: OK");

  console.log("4. Testdatei löschen ...");
  const deletion = await fetch(`http://127.0.0.1:8790/objects/${objectId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!deletion.ok) throw new Error(`Löschen fehlgeschlagen: HTTP ${deletion.status}`);
  objectId = null;
  console.log("   Löschen: OK");

  console.log("5. Prüfen, ob Datei nicht mehr erreichbar ist ...");
  const check = await fetch(`http://127.0.0.1:8790/objects/${uploaded.id}`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (check.status !== 404) throw new Error(`Erwartet HTTP 404, erhalten: ${check.status}`);
  console.log("   Nicht mehr vorhanden: OK");

  console.log("\nALLE 5 TESTS ERFOLGREICH");
} finally {
  if (objectId) console.log("ACHTUNG: Testobjekt verblieben, ID:", objectId);
}
