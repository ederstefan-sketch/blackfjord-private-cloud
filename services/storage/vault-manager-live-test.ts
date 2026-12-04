import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";
import { webcrypto } from "node:crypto";

import { createDirectory } from "../../packages/crypto-client/src/directory-manager.js";

import {
  createVaultFolder,
  uploadVaultFile,
  downloadVaultFile,
  renameVaultEntry,
  moveVaultEntry,
  deleteVaultEntry,
  listVaultEntries
} from "../../packages/crypto-client/src/vault-manager.js";

import {
  syncDirectory,
  loadDirectory,
  deleteDirectory
} from "../../packages/crypto-client/src/directory-sync.js";

import { deleteStoredFile } from "../../packages/crypto-client/src/storage-client.js";

Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: webcrypto
});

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

  let config: {
    ownerId: string;
    vaultKey: CryptoKey;
    storageUrl: string;
    accessToken: string;
    supabaseUrl: string;
    publishableKey: string;
  } | null = null;

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data.user || !data.session) {
      throw error ?? new Error("Anmeldung fehlgeschlagen");
    }

    const vaultKey = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );

    config = {
      ownerId: data.user.id,
      vaultKey,
      storageUrl: "http://127.0.0.1:8787",
      accessToken: data.session.access_token,
      supabaseUrl: url,
      publishableKey: key
    };

    console.log("1. Supabase-Anmeldung: OK");

    await syncDirectory(createDirectory(), config);
    console.log("2. Neues Vault-Verzeichnis angelegt: OK");

    const folderManifest = await createVaultFolder(
      "Live-Testordner",
      null,
      config
    );

    const folder = folderManifest.entries.find(
      entry => entry.kind === "folder"
    );

    if (!folder) throw new Error("Testordner fehlt");

    console.log("3. Ordner erstellt und synchronisiert: OK");

    const originalText = "BLACKFJORD VAULT – verschlüsselter Live-Test";
    const testFile = new File(
      [originalText],
      "geheim.txt",
      { type: "text/plain" }
    );

    let manifest = await uploadVaultFile(
      testFile,
      folder.id,
      config
    );

    let fileEntry = manifest.entries.find(
      entry => entry.kind === "file"
    );

    if (!fileEntry) throw new Error("Dateieintrag fehlt");

    console.log("4. Datei verschlüsselt hochgeladen: OK");

    manifest = await renameVaultEntry(
      fileEntry.id,
      "umbenannt.txt",
      config
    );

    console.log("5. Datei umbenannt: OK");

    manifest = await moveVaultEntry(
      fileEntry.id,
      null,
      config
    );

    console.log("6. Datei in Hauptverzeichnis verschoben: OK");

    const downloaded = await downloadVaultFile(
      fileEntry.id,
      config
    );

    if (
      downloaded.name !== "umbenannt.txt" ||
      await downloaded.text() !== originalText
    ) {
      throw new Error("Heruntergeladene Datei stimmt nicht überein");
    }

    console.log("7. Datei heruntergeladen und entschlüsselt: OK");

    const deletion = await deleteVaultEntry(
      fileEntry.id,
      config
    );

    if (!deletion.fileObjectDeleted) {
      throw new Error("Dateiobjekt konnte nicht gelöscht werden");
    }

    console.log("8. Datei und Verzeichniseintrag gelöscht: OK");

    await deleteVaultEntry(folder.id, config);

    const remaining = await listVaultEntries(config);

    if (remaining.length !== 0) {
      throw new Error("Testverzeichnis ist nicht leer");
    }

    console.log("9. Leerer Ordner gelöscht: OK");

    await deleteDirectory(config);
    config = null;

    console.log("10. Test-Verzeichnis vollständig bereinigt: OK");
    console.log("----------------------------------------");
    console.log("ALLE 10 VAULT-MANAGER-LIVE-TESTS ERFOLGREICH");
  } finally {
    if (config) {
      const remaining = await loadDirectory(config).catch(() => null);

      if (remaining) {
        for (const entry of remaining.entries) {
          if (entry.kind === "file") {
            await deleteStoredFile(
              entry.objectKey,
              config.storageUrl,
              config.accessToken
            ).catch(() => {});
          }
        }
      }

      await deleteDirectory(config).catch(() => {});
    }

    await supabase.auth.signOut();
  }
}

run().catch(error => {
  console.error("VAULT-MANAGER-TEST FEHLGESCHLAGEN:", error.message ?? error);
  process.exitCode = 1;
});
