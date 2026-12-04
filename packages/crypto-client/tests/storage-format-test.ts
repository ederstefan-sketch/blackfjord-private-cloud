import assert from "node:assert/strict";
import {
  createPasswordVault,
  unlockPasswordVault
} from "../src/password-vault.ts";
import {
  encryptFileForVault,
  decryptFileFromVault
} from "../src/file-vault.ts";
import {
  serializeEncryptedFile,
  deserializeEncryptedFile
} from "../src/storage-format.ts";

async function main() {
  const password = "BLACKFJORD-Test-Passwort-2026!";
  const content = "BLACKFJORD STORAGE FORMAT TEST 2026";

  const vault = await createPasswordVault(password);
  console.log("1. Test-Vault erstellt: OK");

  const file = new File([content], "test.txt", {
    type: "text/plain"
  });

  const encrypted = await encryptFileForVault(file, vault.vaultKey);
  console.log("2. Datei verschlüsselt: OK");

  const stored = await serializeEncryptedFile(encrypted);
  const json = JSON.stringify(stored);
  console.log("3. Verschlüsseltes Speicherformat als JSON erstellt: OK");

  const parsed = JSON.parse(json);
  const restored = await deserializeEncryptedFile(parsed);
  console.log("4. JSON erfolgreich wiederhergestellt und geprüft: OK");

  const reopenedVault = await unlockPasswordVault(
    password,
    vault.record
  );

  const decrypted = await decryptFileFromVault(
    restored,
    reopenedVault,
    "test.txt",
    "text/plain"
  );

  assert.equal(await decrypted.text(), content);
  console.log("5. Datei nach JSON-Rundlauf korrekt entschlüsselt: OK");

  const corrupted = {
    ...parsed,
    sha256: "ungueltige-pruefsumme"
  };

  await assert.rejects(deserializeEncryptedFile(corrupted));
  console.log("6. Manipulierte Prüfsumme abgewiesen: OK");

  console.log("-----------------------------");
  console.log("ALLE 6 STORAGE-FORMAT-TESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("STORAGE-FORMAT-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
