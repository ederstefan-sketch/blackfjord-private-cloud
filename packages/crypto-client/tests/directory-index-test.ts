import {
  saveDirectoryPointer,
  getDirectoryPointer,
  deleteDirectoryPointer
} from "../src/directory-index.js";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

async function run(): Promise<void> {
  const originalFetch = globalThis.fetch;

  const ownerId = "123e4567-e89b-42d3-a456-426614174001";
  const objectKey = "123e4567-e89b-42d3-a456-426614174002";

  let savedRow: Record<string, string> | null = null;
  let deleted = false;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const requestHeaders = new Headers(init?.headers);

    assert(
      requestHeaders.get("apikey") === "test-publishable-key",
      "Publishable Key fehlt"
    );

    assert(
      requestHeaders.get("Authorization") === "Bearer test-token",
      "Authorization fehlt"
    );

    if (method === "POST") {
      savedRow = JSON.parse(String(init?.body)) as Record<string, string>;

      return new Response(JSON.stringify([{
        ...savedRow
      }]), {
        status: 201,
        headers: { "Content-Type": "application/json" }
      });
    }

    if (method === "GET") {
      return new Response(
        JSON.stringify(savedRow ? [savedRow] : []),
        { status: 200 }
      );
    }

    if (method === "DELETE") {
      savedRow = null;
      deleted = true;
      return new Response(null, { status: 204 });
    }

    return new Response("Not found", { status: 404 });
  };

  try {
    const saved = await saveDirectoryPointer(
      ownerId,
      objectKey,
      "https://example.supabase.co",
      "test-publishable-key",
      "test-token"
    );

    assert(saved.ownerId === ownerId, "Falscher Benutzer");
    assert(saved.objectKey === objectKey, "Falsche Objekt-ID");
    console.log("1. Verzeichnis-Verweis speichern: OK");

    const loaded = await getDirectoryPointer(
      ownerId,
      "https://example.supabase.co",
      "test-publishable-key",
      "test-token"
    );

    assert(loaded?.objectKey === objectKey, "Verweis nicht gefunden");
    console.log("2. Verzeichnis-Verweis laden: OK");

    await deleteDirectoryPointer(
      ownerId,
      "https://example.supabase.co",
      "test-publishable-key",
      "test-token"
    );

    assert(deleted && savedRow === null, "Verweis wurde nicht gelöscht");
    console.log("3. Verzeichnis-Verweis löschen: OK");

    const empty = await getDirectoryPointer(
      ownerId,
      "https://example.supabase.co",
      "test-publishable-key",
      "test-token"
    );

    assert(empty === null, "Gelöschter Verweis ist noch vorhanden");
    console.log("4. Fehlender Verweis wird korrekt erkannt: OK");

    console.log("--------------------------------");
    console.log("ALLE 4 DIRECTORY-INDEX-TESTS ERFOLGREICH");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
