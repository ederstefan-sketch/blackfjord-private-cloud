import type {
  DirectoryManifest,
  DirectoryEntry
} from "./directory-manager.js";

import {
  createFolder,
  registerFile,
  renameEntry,
  moveEntry,
  deleteEntry
} from "./directory-manager.js";

import {
  uploadEncryptedFile,
  downloadEncryptedFile,
  deleteStoredFile
} from "./storage-client.js";

import {
  loadDirectory,
  syncDirectory
} from "./directory-sync.js";

import type { DirectorySyncConfig } from "./directory-sync.js";

export interface VaultManagerConfig extends DirectorySyncConfig {}

async function currentDirectory(
  config: VaultManagerConfig
): Promise<DirectoryManifest> {
  const manifest = await loadDirectory(config);

  if (!manifest) {
    throw new Error("Kein Verzeichnis vorhanden");
  }

  return manifest;
}

async function saveDirectory(
  manifest: DirectoryManifest,
  config: VaultManagerConfig
): Promise<void> {
  await syncDirectory(manifest, config);
}

export async function createVaultFolder(
  name: string,
  parentId: string | null,
  config: VaultManagerConfig
): Promise<DirectoryManifest> {
  const manifest = await currentDirectory(config);
  const updated = createFolder(manifest, name, parentId);

  await saveDirectory(updated, config);

  return updated;
}

export async function uploadVaultFile(
  file: File,
  parentId: string | null,
  config: VaultManagerConfig
): Promise<DirectoryManifest> {
  const manifest = await currentDirectory(config);

  const uploaded = await uploadEncryptedFile(
    file,
    config.vaultKey,
    config.storageUrl,
    config.accessToken
  );

  try {
    const updated = registerFile(manifest, {
      name: file.name,
      parentId,
      objectKey: uploaded.objectKey,
      mimeType: file.type || "application/octet-stream",
      size: file.size
    });

    await saveDirectory(updated, config);

    return updated;
  } catch (error) {
    await deleteStoredFile(
      uploaded.objectKey,
      config.storageUrl,
      config.accessToken
    ).catch(() => {});

    throw error;
  }
}

export async function downloadVaultFile(
  entryId: string,
  config: VaultManagerConfig
): Promise<File> {
  const manifest = await currentDirectory(config);

  const entry = manifest.entries.find(
    item => item.id === entryId
  );

  if (!entry || entry.kind !== "file") {
    throw new Error("Datei nicht gefunden");
  }

  return downloadEncryptedFile(
    entry.objectKey,
    config.vaultKey,
    entry.name,
    entry.mimeType,
    config.storageUrl,
    config.accessToken
  );
}

export async function renameVaultEntry(
  entryId: string,
  newName: string,
  config: VaultManagerConfig
): Promise<DirectoryManifest> {
  const manifest = await currentDirectory(config);
  const updated = renameEntry(manifest, entryId, newName);

  await saveDirectory(updated, config);

  return updated;
}

export async function moveVaultEntry(
  entryId: string,
  newParentId: string | null,
  config: VaultManagerConfig
): Promise<DirectoryManifest> {
  const manifest = await currentDirectory(config);
  const updated = moveEntry(manifest, entryId, newParentId);

  await saveDirectory(updated, config);

  return updated;
}

export async function deleteVaultEntry(
  entryId: string,
  config: VaultManagerConfig
): Promise<{
  manifest: DirectoryManifest;
  fileObjectDeleted: boolean;
}> {
  const manifest = await currentDirectory(config);

  const entry = manifest.entries.find(
    item => item.id === entryId
  );

  if (!entry) {
    throw new Error("Eintrag nicht gefunden");
  }

  const updated = deleteEntry(manifest, entryId);

  // Erst den Verzeichniseintrag sicher aktualisieren.
  await saveDirectory(updated, config);

  // Erst danach das verschlüsselte Dateiobjekt entfernen.
  if (entry.kind === "file") {
    try {
      await deleteStoredFile(
        entry.objectKey,
        config.storageUrl,
        config.accessToken
      );

      return {
        manifest: updated,
        fileObjectDeleted: true
      };
    } catch {
      return {
        manifest: updated,
        fileObjectDeleted: false
      };
    }
  }

  return {
    manifest: updated,
    fileObjectDeleted: true
  };
}

export async function listVaultEntries(
  config: VaultManagerConfig
): Promise<DirectoryEntry[]> {
  const manifest = await currentDirectory(config);

  return manifest.entries;
}
