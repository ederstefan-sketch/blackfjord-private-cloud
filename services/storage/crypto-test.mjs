import assert from "node:assert/strict";
import {
  encryptFile,
  decryptFile
} from "./dist/crypto/file-crypto.js";

const original = Buffer.from(
  "BLACKFJORD PRIVATE CLOUD - ENCRYPTION TEST"
);

console.log("BLACKFJORD Encryption Core");
console.log("--------------------------");

const encrypted = encryptFile(original);

assert.notDeepEqual(encrypted.encryptedData, original);
console.log("1. AES-256-GCM Verschlüsselung: OK");

const decrypted = decryptFile(
  encrypted.encryptedData,
  encrypted.fileKey
);

assert.deepEqual(decrypted, original);
console.log("2. Entschlüsselung: OK");

const second = encryptFile(original);

assert.notDeepEqual(
  encrypted.encryptedData,
  second.encryptedData
);
console.log("3. Unterschiedliche Verschlüsselung pro Datei: OK");

assert.throws(() =>
  decryptFile(encrypted.encryptedData, second.fileKey)
);
console.log("4. Falscher Schlüssel wird abgewiesen: OK");

const tampered = Buffer.from(encrypted.encryptedData);
tampered[tampered.length - 1] ^= 1;

assert.throws(() =>
  decryptFile(tampered, encrypted.fileKey)
);
console.log("5. Manipulierte Datei wird abgewiesen: OK");

console.log("--------------------------");
console.log("ALLE 5 TESTS ERFOLGREICH");
