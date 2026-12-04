import "dotenv/config";
import { webcrypto } from "node:crypto";
import { File } from "node:buffer";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

import { createPasswordVault } from "../../packages/crypto-client/src/password-vault.js";
import {
  uploadEncryptedFile,
  downloadEncryptedFile,
  deleteStoredFile
} from "../../packages/crypto-client/src/storage-client.js";

Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: webcrypto
});

const baseUrl = "http://127.0.0.1:8787";
const email = process.env.TEST_EMAIL;
const password = process.env.TEST_PASSWORD;
const supabaseUrl = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!email || !password || !supabaseUrl || !publishableKey) {
  throw new Error("Test-Konfiguration unvollständig. Bitte services/storage/.env prüfen.");
}

const supabase = createClient(supabaseUrl, publishableKey, {
  realtime: { transport: WebSocket },
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false
  }
});

let token: string | undefined;
let objectKey: string | undefined;

async function run() {
  try {
    const health = await fetch(`${baseUrl}/health`);
    if (!health.ok) throw new Error("Storage Server nicht erreichbar");
    console.log("1. Storage Server erreichbar: OK");

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data.session) {
      throw error ?? new Error("Supabase-Anmeldung fehlgeschlagen");
    }

    token = data.session.access_token;
    console.log("2. Supabase-Anmeldung: OK");

    const vault = await createPasswordVault("Live-Test-Blackfjord-2026!");
    const originalText = "BLACKFJORD LIVE TEST - VERSCHLUESSELT";
    const originalFile = new File(
      [originalText],
      "blackfjord-live-test.txt",
      { type: "text/plain" }
    );

    const uploaded = await uploadEncryptedFile(
      originalFile,
      vault.vaultKey,
      baseUrl,
      token
    );

    objectKey = uploaded.objectKey;
    console.log("3. Verschlüsselter Upload und Supabase-Registrierung: OK");

    const rawResponse = await fetch(
      `${baseUrl}/objects/${encodeURIComponent(objectKey)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
    );

    if (!rawResponse.ok) {
      throw new Error(`Speicherabruf fehlgeschlagen: ${rawResponse.status}`);
    }

    const rawPayload = await rawResponse.text();

    if (
      rawPayload.includes(originalText) ||
      rawPayload.includes(originalFile.name)
    ) {
      throw new Error("Klartext oder Dateiname im gespeicherten Objekt gefunden");
    }

    console.log("4. Server speichert nur verschlüsselte Dateidaten: OK");

    const downloaded = await downloadEncryptedFile(
      objectKey,
      vault.vaultKey,
      originalFile.name,
      originalFile.type,
      baseUrl,
      token
    );

    if (
      await downloaded.text() !== originalText ||
      downloaded.name !== originalFile.name
    ) {
      throw new Error("Entschlüsselter Dateiinhalt stimmt nicht");
    }

    console.log("5. Download und Entschlüsselung: OK");

    await deleteStoredFile(objectKey, baseUrl, token);
    objectKey = undefined;

    console.log("6. Datei und Supabase-Metadaten gelöscht: OK");
    console.log("----------------------------------------");
    console.log("ALLE 6 LIVE-TESTS ERFOLGREICH");
  } finally {
    if (objectKey && token) {
      await deleteStoredFile(objectKey, baseUrl, token).catch(() => {
        console.error("WARNUNG: Testobjekt konnte nicht automatisch gelöscht werden.");
      });
    }

    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("LIVE-TEST FEHLGESCHLAGEN:", error.message);
  process.exitCode = 1;
});
