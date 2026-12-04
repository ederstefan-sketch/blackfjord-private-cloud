import assert from "node:assert/strict";
import { derivePasswordKey } from "../src/password-kdf.ts";

async function fingerprint(key: CryptoKey): Promise<Uint8Array> {
  // Fester Nonce ausschließlich für diesen deterministischen Test.
  // Niemals so in der produktiven Verschlüsselung verwenden.
  const result = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(12)
    },
    key,
    new TextEncoder().encode("BLACKFJORD KDF TEST")
  );

  return new Uint8Array(result);
}

async function main() {
  const password = "BLACKFJORD-Test-Passwort-2026!";
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const first = await derivePasswordKey(password, salt);
  console.log("1. Argon2id-Schlüssel erzeugt: OK");

  const second = await derivePasswordKey(password, salt);
  console.log("2. Gleicher Salt reproduziert Schlüssel: OK");

  const firstResult = await fingerprint(first.key);
  const secondResult = await fingerprint(second.key);

  assert.deepEqual(firstResult, secondResult);

  const otherSalt = crypto.getRandomValues(new Uint8Array(16));
  const third = await derivePasswordKey(password, otherSalt);
  const thirdResult = await fingerprint(third.key);

  assert.notDeepEqual(firstResult, thirdResult);
  console.log("3. Unterschiedlicher Salt erzeugt anderen Schlüssel: OK");

  await assert.rejects(derivePasswordKey("zu-kurz", salt));
  console.log("4. Zu kurzes Passwort wird abgewiesen: OK");

  assert.equal(first.key.extractable, false);
  console.log("5. Schlüssel ist nicht exportierbar: OK");

  console.log("-----------------------------");
  console.log("ALLE 5 ARGON2ID-TESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("KDF-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
