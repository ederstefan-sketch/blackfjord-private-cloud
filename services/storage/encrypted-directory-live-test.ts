import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";

import {
  createDirectory,
  createFolder
} from "../../packages/crypto-client/src/directory-manager.js";

import {
  uploadEncryptedDirectory,
  downloadEncryptedDirectory,
  deleteEncryptedDirectory
} from "../../packages/crypto-client/src/directory-storage.js";

import {
  saveDirectoryPointer,
  getDirectoryPointer,
  deleteDirectoryPointer
} from "../../packages/crypto-client/src/directory-index.js";

import { webcrypto } from "node:crypto";

Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: webcrypto
});

dotenv.config({ path: ".env" });

async function run(): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const email = process.env.TEST_EMAIL;
  const password = process.env.TEST_PASSWORD;

  if (!url || !key || !email || !password) {
    throw new Error("Supabase-Testkonfiguration fehlt in services/storage/.env");
  }

  const supabase = createClient(url, key, {
    realtime: { transport: WebSocket }
  });

  let objectKey: string | null = null;
  let ownerId: string | null = null;
  let pointerSaved = false;

  try {
    const { data: auth, error: authError } =
      await supabase.auth.signInWithPassword({ email, password });

    if (authError || !auth.user || !auth.session) {
      throw authError ?? new Error("Anmeldung fehlgeschlagen");
    }

    ownerId = auth.user.id;
    const token = auth.session.access_token;

    console.log("1. Supabase-Anmeldung: OK");

    const vaultKey = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );

    let directory = createDirectory();
    directory = createFolder(directory, "BLACKFJORD Live-Test");
    directory = createFolder(
      directory,
      "Privater Ordner",
      directory.entries[0].id
    );

    const uploaded = await uploadEncryptedDirectory(
      directory,
      vaultKey,
      "http://127.0.0.1:8787",
      token
    );

    objectKey = uploaded.objectKey;
    console.log("2. Verschlüsseltes Verzeichnis hochgeladen: OK");

    const saved = await saveDirectoryPointer(
      ownerId,
      objectKey,
      url,
      key,
      token
    );

    pointerSaved = true;

    if (saved.objectKey !== objectKey) {
      throw new Error("Gespeicherter Verweis stimmt nicht");
    }

    console.log("3. Verzeichnis-Verweis in Supabase gespeichert: OK");

    const loaded = await getDirectoryPointer(
      ownerId,
      url,
      key,
      token
    );

    if (!loaded || loaded.objectKey !== objectKey) {
      throw new Error("Verzeichnis-Verweis konnte nicht geladen werden");
    }

    console.log("4. Verzeichnis-Verweis aus Supabase geladen: OK");

    const restored = await downloadEncryptedDirectory(
      loaded.objectKey,
      vaultKey,
      "http://127.0.0.1:8787",
      token
    );

    if (JSON.stringify(restored) !== JSON.stringify(directory)) {
      throw new Error("Wiederhergestelltes Verzeichnis stimmt nicht überein");
    }

    console.log("5. Verzeichnis heruntergeladen und entschlüsselt: OK");

    await deleteDirectoryPointer(ownerId, url, key, token);
    pointerSaved = false;
    console.log("6. Supabase-Verweis gelöscht: OK");

    await deleteEncryptedDirectory(
      objectKey,
      "http://127.0.0.1:8787",
      token
    );

    objectKey = null;
    console.log("7. Testobjekt vom Storage-Server gelöscht: OK");

    console.log("----------------------------------------");
    console.log("ALLE 7 LIVE-VERZEICHNIS-TESTS ERFOLGREICH");
  } finally {
    if (ownerId && pointerSaved) {
      await supabase
        .from("vault_directory_index")
        .delete()
        .eq("owner_id", ownerId);
    }

    if (objectKey && ownerId) {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;

      if (token) {
        await deleteEncryptedDirectory(
          objectKey,
          "http://127.0.0.1:8787",
          token
        ).catch(() => {});
      }
    }

    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("LIVE-TEST FEHLGESCHLAGEN:", error.message ?? error);
  process.exitCode = 1;
});
