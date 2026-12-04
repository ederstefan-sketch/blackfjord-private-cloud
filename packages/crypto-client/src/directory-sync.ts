import type { DirectoryManifest } from "./directory-manager.js";
import {
  uploadEncryptedDirectory,
  downloadEncryptedDirectory,
  deleteEncryptedDirectory
} from "./directory-storage.js";
import {
  getDirectoryPointer,
  saveDirectoryPointer,
  deleteDirectoryPointer
} from "./directory-index.js";

export interface DirectorySyncConfig {
  ownerId: string;
  vaultKey: CryptoKey;
  storageUrl: string;
  accessToken: string;
  supabaseUrl: string;
  publishableKey: string;
}

export interface DirectorySyncResult {
  objectKey: string;
  previousObjectDeleted: boolean;
}

export async function syncDirectory(
  manifest: DirectoryManifest,
  config: DirectorySyncConfig
): Promise<DirectorySyncResult> {
  const previous = await getDirectoryPointer(
    config.ownerId,
    config.supabaseUrl,
    config.publishableKey,
    config.accessToken
  );

  const uploaded = await uploadEncryptedDirectory(
    manifest,
    config.vaultKey,
    config.storageUrl,
    config.accessToken
  );

  try {
    await saveDirectoryPointer(
      config.ownerId,
      uploaded.objectKey,
      config.supabaseUrl,
      config.publishableKey,
      config.accessToken
    );
  } catch (error) {
    await deleteEncryptedDirectory(
      uploaded.objectKey,
      config.storageUrl,
      config.accessToken
    ).catch(() => {});
    throw error;
  }

  let previousObjectDeleted = true;

  if (previous && previous.objectKey !== uploaded.objectKey) {
    try {
      await deleteEncryptedDirectory(
        previous.objectKey,
        config.storageUrl,
        config.accessToken
      );
    } catch {
      previousObjectDeleted = false;
    }
  }

  return {
    objectKey: uploaded.objectKey,
    previousObjectDeleted
  };
}

export async function loadDirectory(
  config: DirectorySyncConfig
): Promise<DirectoryManifest | null> {
  const pointer = await getDirectoryPointer(
    config.ownerId,
    config.supabaseUrl,
    config.publishableKey,
    config.accessToken
  );

  if (!pointer) return null;

  return downloadEncryptedDirectory(
    pointer.objectKey,
    config.vaultKey,
    config.storageUrl,
    config.accessToken
  );
}

export async function deleteDirectory(
  config: DirectorySyncConfig
): Promise<void> {
  const pointer = await getDirectoryPointer(
    config.ownerId,
    config.supabaseUrl,
    config.publishableKey,
    config.accessToken
  );

  if (!pointer) return;

  await deleteDirectoryPointer(
    config.ownerId,
    config.supabaseUrl,
    config.publishableKey,
    config.accessToken
  );

  await deleteEncryptedDirectory(
    pointer.objectKey,
    config.storageUrl,
    config.accessToken
  );
}
