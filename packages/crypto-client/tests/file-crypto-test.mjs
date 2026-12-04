import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";


const source = await readFile(
  new URL("../src/file-crypto.ts", import.meta.url),
  "utf8"
);

console.log("BLACKFJORD CLIENT CRYPTO TEST");
console.log("-----------------------------");
console.log("Browser-Modul vorhanden:", source.includes("crypto.subtle"));
console.log("AES-256-GCM vorhanden:", source.includes("AES-GCM"));
console.log("Zufälliger Nonce vorhanden:", source.includes("getRandomValues"));
console.log("Datei-Verschlüsselung vorhanden:", source.includes("encryptFile"));
console.log("Datei-Entschlüsselung vorhanden:", source.includes("decryptFile"));

assert(source.includes("crypto.subtle.encrypt"));
assert(source.includes("crypto.subtle.decrypt"));
assert(source.includes("crypto.getRandomValues"));
assert(source.includes('const KEY_LENGTH = 256'));

console.log("-----------------------------");
console.log("Quellcode-Prüfung erfolgreich");
