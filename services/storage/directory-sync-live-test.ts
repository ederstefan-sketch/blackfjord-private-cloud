import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";
import { webcrypto } from "node:crypto";

import {
  createDirectory,
  createFolder
} from "../../packages/crypto-client/src/directory-manager.js";

import {
  syncDirectory,
  loadDirectory,
  deleteDirectory
} from "../../packages/crypto-client/src/directory-sync.js";

import {
  deleteEncryptedDirectory
} from "../../packages/crypto-client/src/directory-storage.js";

Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: webcrypto
});

dotenv.config({ path: "services/storage/.env" });

async function run(): Promise<void> {
  const url = process.env.SUPABASE_URL!;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
  const email = process.env.TEST_EMAIL!;
  const password = process.env.TEST_PASSWORD!;

  if (!url || !key || !email || !password) {
    throw new Error("Supabase-Testkonfiguration fehlt");
  }

  const supabase = createClient(url, key, {
    realtime: { transport: WebSocket }
  });

  let ownerId: string | null = null;
  let token: string | null = null;
  let firstObjectKey: string | null = null;

  const vaultKey = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );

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

    const config = {
      ownerId,
      vaultKey,
      storageUrl: "http://127.0.0.1:8787",
      accessToken: token,
      supabaseUrl: url,
      publishableKey: key
    };

    console.log("1. Supabase-Anmeldung: OK");

    let directory = createDirectory();
    directory = createFolder(directory, "BLACKFJORD Sync-Test");

    const first = await syncDirectory(directory, config);
    firstObjectKey = first.objectKey;

    if (!first.previousObjectDeleted) {
      throw new Error("Unerwarteter Status bei erster Synchronisierung");
    }

    console.log("2. Erste Verzeichnisversion synchronisiert: OK");

    directory = createFolder(directory, "Version Zwei");

    const second = await syncDirectory(directory, config);

    if (second.objectKey === first.objectKey) {
      throw new Error("Neue Version hat keinen neuen Objektschlüssel");
    }

    console.log("3. Zweite Verzeichnisversion synchronisiert: OK");

    if (!second.previousObjectDeleted) {
      throw new Error("Alte Version konnte nicht gelöscht werden");
    }

    console.log("4. Alte Verzeichnisversion entfernt: OK");

    const restored = await loadDirectory(config);

    if (!restored || JSON.stringify(restored) !== JSON.stringify(directory)) {
      throw new Error("Geladene Version stimmt nicht mit Version Zwei überein");
    }

    console.log("5. Aktuelle Version geladen und entschlüsselt: OK");

    const oldResponse = await fetch(
      `http://127.0.0.1:8787/objects/${first.objectKey}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (oldResponse.status !== 404) {
      throw new Error(`Altes Objekt ist noch erreichbar: HTTP ${oldResponse.status}`);
    }

    console.log("6. Alte Version ist serverseitig nicht mehr vorhanden: OK");

    await deleteDirectory(config);
    console.log("7. Aktueller Verweis und Testobjekt bereinigt: OK");

    firstObjectKey = null;

    console.log("----------------------------------------");
    console.log("ALLE 7 DIRECTORY-SYNC-LIVE-TESTS ERFOLGREICH");
  } finally {
    if (ownerId && token) {
      await supabase
        .from("vault_directory_index")
        .delete()
        .eq("owner_id", ownerId);

      if (firstObjectKey) {
        await deleteEncryptedDirectory(
          firstObjectKey,
          "http://127.0.0.1:8787",
          token
        ).catch(() => {});
      }
    }

    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("SYNC-LIVE-TEST FEHLGESCHLAGEN:", error.message ?? error);
  process.exitCode = 1;
});
