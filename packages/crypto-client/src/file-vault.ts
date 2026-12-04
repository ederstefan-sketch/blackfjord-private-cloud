import {
  generateFileKey,
  encryptFile,
  decryptFile,
  type EncryptedFile
} from "./file-crypto.js";

import {
  wrapCryptoKey,
  unwrapCryptoKey,
  type WrappedKey
} from "./vault-key.js";

export interface VaultEncryptedFile {
  version: 1;
  encryptedFile: EncryptedFile;
  wrappedFileKey: WrappedKey;
}

export async function encryptFileForVault(
  file: File,
  vaultKey: CryptoKey
): Promise<VaultEncryptedFile> {
  const fileKey = await generateFileKey();

  const encryptedFile = await encryptFile(file, fileKey);

  const wrappedFileKey = await wrapCryptoKey(
    fileKey,
    vaultKey,
    "file"
  );

  return {
    version: 1,
    encryptedFile,
    wrappedFileKey
  };
}

export async function decryptFileFromVault(
  encrypted: VaultEncryptedFile,
  vaultKey: CryptoKey,
  filename: string,
  mimeType: string
): Promise<File> {
  if (encrypted.version !== 1) {
    throw new Error("Ungültiges Dateiformat");
  }

  const fileKey = await unwrapCryptoKey(
    encrypted.wrappedFileKey,
    vaultKey,
    "file"
  );

  return decryptFile(
    encrypted.encryptedFile,
    fileKey,
    filename,
    mimeType
  );
}
