import assert from "node:assert/strict";
import {
  generateVaultKey,
  generateRecoveryKey,
  wrapCryptoKey,
  unwrapCryptoKey
} from "../src/vault-key.ts";

async function main() {
  const vaultKey = await generateVaultKey();
  const recoveryKey = await generateRecoveryKey();

  console.log("1. Vault-Hauptschlüssel erzeugt: OK");
  console.log("2. Wiederherstellungsschlüssel erzeugt: OK");

  const passwordWrappingKey = await generateVaultKey();

  const passwordPackage = await wrapCryptoKey(
    vaultKey,
    passwordWrappingKey,
    "vault-password"
  );

  console.log("3. Vault mit Passwort-Schlüssel verpackt: OK");

  const recoveryPackage = await wrapCryptoKey(
    vaultKey,
    recoveryKey,
    "vault-recovery"
  );

  console.log("4. Vault mit Recovery-Schlüssel verpackt: OK");

  const restoredByPassword = await unwrapCryptoKey(
    passwordPackage,
    passwordWrappingKey,
    "vault-password"
  );

  const restoredByRecovery = await unwrapCryptoKey(
    recoveryPackage,
    recoveryKey,
    "vault-recovery"
  );

  const originalBytes = new Uint8Array(
    await crypto.subtle.exportKey("raw", vaultKey)
  );

  const passwordBytes = new Uint8Array(
    await crypto.subtle.exportKey("raw", restoredByPassword)
  );

  const recoveryBytes = new Uint8Array(
    await crypto.subtle.exportKey("raw", restoredByRecovery)
  );

  assert.deepEqual(passwordBytes, originalBytes);
  assert.deepEqual(recoveryBytes, originalBytes);

  console.log("5. Wiederherstellung mit Passwort-Schlüssel: OK");
  console.log("6. Wiederherstellung mit Recovery-Schlüssel: OK");

  const wrongKey = await generateVaultKey();

  await assert.rejects(
    unwrapCryptoKey(
      passwordPackage,
      wrongKey,
      "vault-password"
    )
  );

  console.log("7. Falscher Schlüssel wird abgewiesen: OK");

  await assert.rejects(
    unwrapCryptoKey(
      passwordPackage,
      passwordWrappingKey,
      "vault-recovery"
    )
  );

  console.log("8. Falscher Verwendungszweck wird abgewiesen: OK");

  console.log("-----------------------------");
  console.log("ALLE 8 VAULT-TESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("VAULT-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
