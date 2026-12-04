import assert from "node:assert/strict";
import {
  generateFileKey,
  encryptFile,
  decryptFile,
  exportFileKey,
  importFileKey
} from "../src/file-crypto.ts";

async function main() {
  const original = new File(
    ["BLACKFJORD PRIVATE CLOUD – GEHEIMER TESTINHALT"],
    "test.txt",
    { type: "text/plain" }
  );

  const key = await generateFileKey();
  console.log("1. AES-256-Schlüssel erzeugt: OK");

  const encrypted = await encryptFile(original, key);
  console.log("2. Datei verschlüsselt: OK");

  const decrypted = await decryptFile(
    encrypted, key, original.name, original.type
  );

  assert.equal(await decrypted.text(), await original.text());
  console.log("3. Datei korrekt entschlüsselt: OK");

  const rawKey = await exportFileKey(key);
  assert.equal(rawKey.length, 32);

  const importedKey = await importFileKey(rawKey);
  const decryptedAgain = await decryptFile(
    encrypted, importedKey, original.name, original.type
  );

  assert.equal(await decryptedAgain.text(), await original.text());
  console.log("4. Schlüssel exportiert und importiert: OK");

  const wrongKey = await generateFileKey();

  await assert.rejects(
    decryptFile(encrypted, wrongKey, original.name, original.type)
  );
  console.log("5. Falscher Schlüssel abgewiesen: OK");

  const damagedBytes = new Uint8Array(encrypted.ciphertext.slice(0));
  damagedBytes[0] ^= 1;

  await assert.rejects(
    decryptFile(
      { ...encrypted, ciphertext: damagedBytes.buffer },
      key,
      original.name,
      original.type
    )
  );
  console.log("6. Manipulierte Datei abgewiesen: OK");

  console.log("-----------------------------");
  console.log("ALLE 6 FUNKTIONSTESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
