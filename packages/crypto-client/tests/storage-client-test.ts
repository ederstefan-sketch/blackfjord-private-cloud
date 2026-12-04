import { webcrypto } from "node:crypto";
import { createPasswordVault } from "../src/password-vault.js";
import {
  uploadEncryptedFile,
  downloadEncryptedFile,
  deleteStoredFile
} from "../src/storage-client.js";

Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: webcrypto
});

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

async function expectError(action: () => Promise<unknown>): Promise<void> {
  let failed = false;
  try {
    await action();
  } catch {
    failed = true;
  }
  assert(failed, "Fehler wurde nicht erkannt");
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
      }), {
        status: 201,
        headers: { "Content-Type": "application/json" }
      });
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
    const vault = await createPasswordVault("Test-Passwort-2026!");
    const originalText = "BLACKFJORD-PRIVATE-TEST-INHALT";
    const originalFile = new File(
      [originalText],
      "geheimes-foto.txt",
      { type: "text/plain" }
    );

    const uploaded = await uploadEncryptedFile(
      originalFile,
      vault.vaultKey,
      "http://localhost:8787",
      "test-token"
    );

    assert(uploaded.objectKey === objectId, "Falsche Objekt-ID");
    assert(storedPayload.length > 0, "Upload fehlt");
    assert(!storedPayload.includes(originalText), "Klartext im Upload");
    assert(!storedPayload.includes("geheimes-foto.txt"), "Dateiname im Upload");
    console.log("1. Verschlüsselter Upload ohne Klartext und Dateiname: OK");

    const downloaded = await downloadEncryptedFile(
      uploaded.objectKey,
      vault.vaultKey,
      originalFile.name,
      originalFile.type,
      "http://localhost:8787",
      "test-token"
    );

    assert(await downloaded.text() === originalText, "Dateiinhalt stimmt nicht");
    assert(downloaded.name === originalFile.name, "Dateiname stimmt nicht");
    console.log("2. Download und Entschlüsselung: OK");

    const validPayload = storedPayload;
    storedPayload = validPayload.slice(0, -4) + "AAAA";

    await expectError(() => downloadEncryptedFile(
      uploaded.objectKey,
      vault.vaultKey,
      originalFile.name,
      originalFile.type,
      "http://localhost:8787",
      "test-token"
    ));
    console.log("3. Manipulierte Daten werden abgewiesen: OK");

    storedPayload = validPayload;

    await deleteStoredFile(
      uploaded.objectKey,
      "http://localhost:8787",
      "test-token"
    );

    assert(deleted && storedPayload === "", "Löschen fehlgeschlagen");
    console.log("4. Datei löschen: OK");

    console.log("--------------------------------");
    console.log("ALLE 4 STORAGE-CLIENT-TESTS ERFOLGREICH");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
