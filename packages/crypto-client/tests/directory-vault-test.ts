import { webcrypto } from "node:crypto";

Object.defineProperty(globalThis, "crypto", {
  value: webcrypto,
  configurable: true
});

import {
  createDirectory,
  createFolder,
  registerFile,
  renameEntry,
  moveEntry,
  deleteEntry,
  listChildren
} from "../src/directory-manager.js";

import {
  encryptDirectory,
  decryptDirectory
} from "../src/directory-vault.js";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function expectError(fn: () => unknown, message: string): void {
  let rejected = false;

  try {
    fn();
  } catch {
    rejected = true;
  }

  assert(rejected, message);
}

async function run(): Promise<void> {
  const vaultKey = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );

  let directory = createDirectory();

  directory = createFolder(directory, "Fotos");
  const photosFolder = directory.entries[0];

  directory = createFolder(directory, "Urlaub", photosFolder.id);
  const holidayFolder = directory.entries.find(
    entry => entry.name === "Urlaub"
  )!;

  directory = registerFile(directory, {
    name: "strand.jpg",
    parentId: holidayFolder.id,
    objectKey: crypto.randomUUID(),
    mimeType: "image/jpeg",
    size: 12345
  });

  assert(directory.entries.length === 3, "Ordner und Datei angelegt");

  expectError(
    () => createFolder(directory, "Fotos"),
    "Doppelte Namen müssen verhindert werden"
  );

  expectError(
    () => moveEntry(directory, photosFolder.id, holidayFolder.id),
    "Zyklische Ordnerbewegung muss verhindert werden"
  );

  const file = directory.entries.find(
    entry => entry.kind === "file"
  )!;

  directory = renameEntry(directory, file.id, "urlaub.jpg");
  directory = moveEntry(directory, file.id, photosFolder.id);

  assert(
    listChildren(directory, photosFolder.id).some(
      entry => entry.name === "urlaub.jpg"
    ),
    "Umbenennen und Verschieben funktionieren"
  );

  expectError(
    () => deleteEntry(directory, photosFolder.id),
    "Nicht leere Ordner dürfen nicht gelöscht werden"
  );

  directory = deleteEntry(directory, file.id);
  directory = deleteEntry(directory, holidayFolder.id);

  assert(directory.entries.length === 1, "Einträge gelöscht");

  const encrypted = await encryptDirectory(directory, vaultKey);
  const restored = await decryptDirectory(encrypted, vaultKey);

  assert(
    JSON.stringify(restored) === JSON.stringify(directory),
    "Verschlüsselter Verzeichnisbaum korrekt wiederhergestellt"
  );

  assert(
    !JSON.stringify(encrypted).includes("Fotos"),
    "Ordnernamen sind nicht im verschlüsselten Datensatz sichtbar"
  );

  const tampered = {
    ...encrypted,
    ciphertext:
      encrypted.ciphertext.slice(0, -4) + "AAAA"
  };

  let tamperRejected = false;

  try {
    await decryptDirectory(tampered, vaultKey);
  } catch {
    tamperRejected = true;
  }

  assert(tamperRejected, "Manipulierte Daten werden abgewiesen");

  console.log("1. Ordner und Unterordner: OK");
  console.log("2. Dateien registrieren: OK");
  console.log("3. Doppelte Namen verhindern: OK");
  console.log("4. Zyklische Verschiebungen verhindern: OK");
  console.log("5. Umbenennen und Verschieben: OK");
  console.log("6. Löschen und Schutz nicht leerer Ordner: OK");
  console.log("7. Verzeichnis verschlüsseln und wiederherstellen: OK");
  console.log("8. Ordnernamen bleiben geheim: OK");
  console.log("9. Manipulierte Daten abweisen: OK");
  console.log("--------------------------------");
  console.log("ALLE 9 VERZEICHNIS-TESTS ERFOLGREICH");
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
