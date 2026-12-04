import type { VaultEncryptedFile } from "./file-vault.js";

export interface StoredEncryptedFile {
  version: 1;
  algorithm: "AES-256-GCM";
  fileNonce: string;
  fileCiphertext: string;
  wrappedKey: {
    version: 1;
    algorithm: "AES-256-GCM";
    purpose: "file";
    nonce: string;
    ciphertext: string;
  };
  sha256: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

export async function serializeEncryptedFile(
  encrypted: VaultEncryptedFile
): Promise<StoredEncryptedFile> {
  if (
    encrypted.version !== 1 ||
    encrypted.encryptedFile.version !== 1 ||
    encrypted.encryptedFile.algorithm !== "AES-256-GCM" ||
    encrypted.wrappedFileKey.purpose !== "file"
  ) {
    throw new Error("Ungültiges verschlüsseltes Dateiformat");
  }

  const fileCiphertext = new Uint8Array(
    encrypted.encryptedFile.ciphertext
  );

  const fileNonce = encrypted.encryptedFile.nonce;
  const keyNonce = encrypted.wrappedFileKey.nonce;
  const keyCiphertext = new Uint8Array(
    encrypted.wrappedFileKey.ciphertext
  );

  if (
    fileNonce.length !== 12 ||
    keyNonce.length !== 12 ||
    keyCiphertext.length !== 48 ||
    fileCiphertext.length < 16
  ) {
    throw new Error("Ungültige Länge verschlüsselter Daten");
  }

  const digest = await crypto.subtle.digest(
    "SHA-256",
    fileCiphertext
  );

  return {
    version: 1,
    algorithm: "AES-256-GCM",
    fileNonce: toBase64(fileNonce),
    fileCiphertext: toBase64(fileCiphertext),
    wrappedKey: {
      version: 1,
      algorithm: "AES-256-GCM",
      purpose: "file",
      nonce: toBase64(keyNonce),
      ciphertext: toBase64(keyCiphertext)
    },
    sha256: toBase64(new Uint8Array(digest))
  };
}

export async function deserializeEncryptedFile(
  stored: StoredEncryptedFile
): Promise<VaultEncryptedFile> {
  if (
    stored.version !== 1 ||
    stored.algorithm !== "AES-256-GCM" ||
    stored.wrappedKey.version !== 1 ||
    stored.wrappedKey.algorithm !== "AES-256-GCM" ||
    stored.wrappedKey.purpose !== "file"
  ) {
    throw new Error("Ungültiges Speicherformat");
  }

  const fileNonce = fromBase64(stored.fileNonce);
  const fileCiphertext = fromBase64(stored.fileCiphertext);
  const keyNonce = fromBase64(stored.wrappedKey.nonce);
  const keyCiphertext = fromBase64(stored.wrappedKey.ciphertext);

  if (
    fileNonce.length !== 12 ||
    keyNonce.length !== 12 ||
    keyCiphertext.length !== 48 ||
    fileCiphertext.length < 16
  ) {
    throw new Error("Ungültige Datenlänge");
  }

  const digest = await crypto.subtle.digest(
    "SHA-256",
    fileCiphertext
  );

  const actualHash = toBase64(new Uint8Array(digest));

  if (actualHash !== stored.sha256) {
    throw new Error("SHA-256-Prüfung fehlgeschlagen");
  }

  return {
    version: 1,
    encryptedFile: {
      version: 1,
      algorithm: "AES-256-GCM",
      nonce: fileNonce,
      ciphertext: toArrayBuffer(fileCiphertext)
    },
    wrappedFileKey: {
      version: 1,
      algorithm: "AES-256-GCM",
      purpose: "file",
      nonce: keyNonce,
      ciphertext: toArrayBuffer(keyCiphertext)
    }
  };
}
