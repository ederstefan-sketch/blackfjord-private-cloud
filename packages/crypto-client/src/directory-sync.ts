import type { DirectoryManifest } from "./directory-manager.js";
import {
  uploadEncryptedDirectory,
  downloadEncryptedDirectory,
  deleteEncryptedDirectory
} from "./directory-storage.js";
import { requestStorageCapability } from "./mesh-capability.js";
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
  gatewayUrl: string;
  nodeId: string;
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

  const uploadCapability = await requestStorageCapability(
    config.gatewayUrl, config.accessToken, config.nodeId, "upload"
  );

  const uploaded = await uploadEncryptedDirectory(
    manifest,
    config.vaultKey,
    config.storageUrl,
    config.accessToken,
    uploadCapability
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
    const cleanupCapability = await requestStorageCapability(
      config.gatewayUrl, config.accessToken, config.nodeId, "delete"
    ).catch(() => "");

    if (cleanupCapability) {
      await deleteEncryptedDirectory(
        uploaded.objectKey,
        config.storageUrl,
        config.accessToken,
        cleanupCapability
      ).catch(() => {});
    }
    throw error;
  }

  let previousObjectDeleted = true;

  if (previous && previous.objectKey !== uploaded.objectKey) {
    try {
      const deleteCapability = await requestStorageCapability(
        config.gatewayUrl, config.accessToken, config.nodeId, "delete"
      );

      await deleteEncryptedDirectory(
        previous.objectKey,
        config.storageUrl,
        config.accessToken,
        deleteCapability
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

  const readCapability = await requestStorageCapability(
    config.gatewayUrl, config.accessToken, config.nodeId, "read"
  );

  return downloadEncryptedDirectory(
    pointer.objectKey,
    config.vaultKey,
    config.storageUrl,
    config.accessToken,
    readCapability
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

  const deleteCapability = await requestStorageCapability(
    config.gatewayUrl, config.accessToken, config.nodeId, "delete"
  );

  await deleteEncryptedDirectory(
    pointer.objectKey,
    config.storageUrl,
    config.accessToken,
    deleteCapability
  );
}
