import assert from "node:assert/strict";
import {
  generateRecoveryCode,
  importRecoveryKey
} from "../src/recovery-key.ts";

async function main() {
  const code = await generateRecoveryCode();
  console.log("1. Recovery-Code erzeugt: OK");

  assert.equal(atob(code).length, 32);
  console.log("2. Recovery-Code enthält 256 Bit: OK");

  const key = await importRecoveryKey(code);
  console.log("3. Recovery-Code als Schlüssel importiert: OK");

  assert.equal(key.extractable, false);
  console.log("4. Schlüssel ist nicht exportierbar: OK");

  const secondCode = await generateRecoveryCode();
  assert.notEqual(code, secondCode);
  console.log("5. Jeder Recovery-Code ist zufällig und einzigartig: OK");

  await assert.rejects(importRecoveryKey("ungueltig"));
  console.log("6. Ungültiger Recovery-Code wird abgewiesen: OK");

  console.log("-----------------------------");
  console.log("ALLE 6 RECOVERY-TESTS ERFOLGREICH");
}

main().catch(error => {
  console.error("RECOVERY-TEST FEHLGESCHLAGEN:", error);
  process.exitCode = 1;
});
