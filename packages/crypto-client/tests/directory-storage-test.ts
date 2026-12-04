import { webcrypto } from "node:crypto";

Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: webcrypto
});

import {
  createDirectory,
  createFolder
} from "../src/directory-manager.js";

import {
  uploadEncryptedDirectory,
  downloadEncryptedDirectory,
  deleteEncryptedDirectory
} from "../src/directory-storage.js";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

async function run(): Promise<void> {
  const originalFetch = globalThis.fetch;
  let storedPayload = "";
  let deleted = false;
  const objectId = "123e4567-e89b-42d3-a456-426614174000";

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";

    assert(
      new Headers(init?.headers).get("Authorization") === "Bearer test-token",
      "Authorization fehlt"
    );

    if (method === "POST" && url.endsWith("/objects")) {
      storedPayload = String(init?.body ?? "");

      return new Response(JSON.stringify({
        id: objectId,
        size: new TextEncoder().encode(storedPayload).length,
        sha256: "a".repeat(64)
      }), { status: 201 });
    }

    if (method === "GET" && url.endsWith(`/objects/${objectId}`)) {
      if (!storedPayload) return new Response("", { status: 404 });
      return new Response(storedPayload, { status: 200 });
    }

    if (method === "DELETE" && url.endsWith(`/objects/${objectId}`)) {
      storedPayload = "";
      deleted = true;
      return new Response(JSON.stringify({ deleted: true }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404
    });
  };

  try {
    const vaultKey = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );

    let directory = createDirectory();
    directory = createFolder(directory, "Private Fotos");
    directory = createFolder(
      directory,
      "Urlaub",
      directory.entries[0].id
    );

    const uploaded = await uploadEncryptedDirectory(
      directory,
      vaultKey,
      "http://localhost:8787",
      "test-token"
    );

    assert(uploaded.objectKey === objectId, "Falsche Objekt-ID");
    assert(storedPayload.length > 0, "Verzeichnis wurde nicht gespeichert");
    assert(
      !storedPayload.includes("Private Fotos") &&
      !storedPayload.includes("Urlaub"),
      "Ordnernamen sind im gespeicherten Objekt sichtbar"
    );

    console.log("1. Verschlüsseltes Verzeichnis hochgeladen: OK");
    console.log("2. Ordnernamen bleiben verborgen: OK");

    const restored = await downloadEncryptedDirectory(
      uploaded.objectKey,
      vaultKey,
      "http://localhost:8787",
      "test-token"
    );

    assert(
      JSON.stringify(restored) === JSON.stringify(directory),
      "Verzeichnis stimmt nach dem Download nicht überein"
    );

    console.log("3. Verzeichnis heruntergeladen und entschlüsselt: OK");

    let tamperRejected = false;
    const validPayload = storedPayload;
    storedPayload = validPayload.slice(0, -4) + "AAAA";

    try {
      await downloadEncryptedDirectory(
        uploaded.objectKey,
        vaultKey,
        "http://localhost:8787",
        "test-token"
      );
    } catch {
      tamperRejected = true;
    }

    assert(tamperRejected, "Manipulierte Daten wurden akzeptiert");
    console.log("4. Manipulierte Verzeichnisdaten abgewiesen: OK");

    storedPayload = validPayload;

    await deleteEncryptedDirectory(
      uploaded.objectKey,
      "http://localhost:8787",
      "test-token"
    );

    assert(deleted && storedPayload === "", "Löschen fehlgeschlagen");
    console.log("5. Verschlüsseltes Verzeichnis gelöscht: OK");

    console.log("--------------------------------");
    console.log("ALLE 5 DIRECTORY-STORAGE-TESTS ERFOLGREICH");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
