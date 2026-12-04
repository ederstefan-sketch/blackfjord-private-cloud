import assert from "node:assert/strict";
import {
  createPasswordVault,
  unlockPasswordVault,
  unlockRecoveryVault
} from "../src/password-vault.ts";

async function fingerprint(key: CryptoKey): Promise<Uint8Array> {
  // Fester Nonce ausschließlich für diesen isolierten Test.
  const result = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: new Uint8Array(12) },
    key,
    new TextEncoder().encode("BLACKFJORD DUAL UNLOCK TEST")
  );

  return new Uint8Array(result);
}

async function main() {
  const password = "BLACKFJORD-Test-Passwort-2026!";

  const created = await createPasswordVault(password);
  console.log("1. Vault mit Passwort und Recovery erstellt: OK");

  const passwordUnlocked = await unlockPasswordVault(
    password,
    created.record
  );
  console.log("2. Öffnen mit Passwort: OK");

  const recoveryUnlocked = await unlockRecoveryVault(
    created.recoveryCode,
    created.record
  );
  console.log("3. Öffnen mit Recovery-Code: OK");

  const original = await fingerprint(created.vaultKey);
  const fromPassword = await fingerprint(passwordUnlocked);
  const fromRecovery = await fingerprint(recoveryUnlocked);

  assert.deepEqual(original, fromPassword);
  assert.deepEqual(original, fromRecovery);
  console.log("4. Beide Wege öffnen denselben Vault-Schlüssel: OK");

  await assert.rejects(
    unlockPasswordVault("Falsches-Passwort-2026!", created.record)
  );
  console.log("5. Falsches Passwort abgewiesen: OK");

  await assert.rejects(
    unlockRecoveryVault("A".repeat(44), created.record)
  );
  console.log("6. Falscher Recovery-Code abgewiesen: OK");

  console.log("-----------------------------");
  console.log("ALLE 6 DUAL-UNLOCK-TESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("DUAL-UNLOCK-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
