import assert from "node:assert/strict";
import {
  createPasswordVault,
  unlockPasswordVault
} from "../src/password-vault.ts";

async function main() {
  const password = "BLACKFJORD-Test-Passwort-2026!";

  const created = await createPasswordVault(password);
  console.log("1. Vault erstellt: OK");

  assert.equal(created.record.version, 1);
  assert.equal(created.record.kdf, "Argon2id");
  console.log("2. Vault-Datensatz erstellt: OK");

  const unlocked = await unlockPasswordVault(
    password,
    created.record
  );

  const originalTest = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: new Uint8Array(12) },
    created.vaultKey,
    new TextEncoder().encode("BLACKFJORD VAULT TEST")
  );

  const unlockedTest = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: new Uint8Array(12) },
    unlocked,
    new TextEncoder().encode("BLACKFJORD VAULT TEST")
  );

  assert.deepEqual(
    new Uint8Array(originalTest),
    new Uint8Array(unlockedTest)
  );
  console.log("3. Vault mit richtigem Passwort geöffnet: OK");

  await assert.rejects(
    unlockPasswordVault("Falsches-Passwort-2026!", created.record)
  );
  console.log("4. Falsches Passwort abgewiesen: OK");

  assert.equal(created.vaultKey.extractable, true);
  console.log("5. Vault-Schlüssel für Schlüsselverwaltung verfügbar: OK");

  console.log("-----------------------------");
  console.log("ALLE 5 PASSWORT-VAULT-TESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("PASSWORT-VAULT-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
