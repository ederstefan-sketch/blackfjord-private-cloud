import assert from "node:assert/strict";
import {
  createPasswordVault,
  unlockPasswordVault
} from "../src/password-vault.ts";
import {
  encryptFileForVault,
  decryptFileFromVault
} from "../src/file-vault.ts";

async function main() {
  const password = "BLACKFJORD-Test-Passwort-2026!";
  const originalContent = "BLACKFJORD PRIVATE CLOUD – DATEI TEST 2026";

  const created = await createPasswordVault(password);
  console.log("1. Vault erstellt: OK");

  const sourceFile = new File(
    [originalContent],
    "test.txt",
    { type: "text/plain" }
  );

  const encrypted = await encryptFileForVault(
    sourceFile,
    created.vaultKey
  );
  console.log("2. Datei verschlüsselt und Dateischlüssel verpackt: OK");

  const reopenedVault = await unlockPasswordVault(
    password,
    created.record
  );
  console.log("3. Vault erneut geöffnet: OK");

  const decryptedFile = await decryptFileFromVault(
    encrypted,
    reopenedVault,
    "test.txt",
    "text/plain"
  );

  assert.equal(await decryptedFile.text(), originalContent);
  console.log("4. Datei korrekt entschlüsselt: OK");

  const wrongVault = await createPasswordVault(
    "ANDERES-Test-Passwort-2026!"
  );

  await assert.rejects(
    decryptFileFromVault(
      encrypted,
      wrongVault.vaultKey,
      "test.txt",
      "text/plain"
    )
  );
  console.log("5. Falscher Vault-Schlüssel abgewiesen: OK");

  const tampered = {
    ...encrypted,
    encryptedFile: {
      ...encrypted.encryptedFile,
      ciphertext: encrypted.encryptedFile.ciphertext.slice(0)
    }
  };

  const altered = new Uint8Array(tampered.encryptedFile.ciphertext);
  altered[0] ^= 1;
  tampered.encryptedFile.ciphertext = altered.buffer;

  await assert.rejects(
    decryptFileFromVault(
      tampered,
      reopenedVault,
      "test.txt",
      "text/plain"
    )
  );
  console.log("6. Manipulierte Datei abgewiesen: OK");

  console.log("-----------------------------");
  console.log("ALLE 6 FILE-VAULT-TESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("FILE-VAULT-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
