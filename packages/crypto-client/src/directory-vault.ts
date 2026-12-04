import type { DirectoryManifest } from "./directory-manager.js";

const ALGORITHM = "AES-GCM";
const NONCE_LENGTH = 12;
const AAD = new TextEncoder().encode(
  "BLACKFJORD|DIRECTORY|v1"
);

export interface EncryptedDirectory {
  version: 1;
  algorithm: "AES-256-GCM";
  nonce: string;
  ciphertext: string;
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

  return Uint8Array.from(
    binary,
    character => character.charCodeAt(0)
  );
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

export async function encryptDirectory(
  manifest: DirectoryManifest,
  vaultKey: CryptoKey
): Promise<EncryptedDirectory> {
  if (
    manifest.version !== 1 ||
    !Array.isArray(manifest.entries)
  ) {
    throw new Error("Ungültiges Verzeichnisformat");
  }

  const nonce = crypto.getRandomValues(
    new Uint8Array(NONCE_LENGTH)
  );

  const plaintext = new TextEncoder().encode(
    JSON.stringify(manifest)
  );

  try {
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: ALGORITHM,
        iv: nonce,
        additionalData: AAD
      },
      vaultKey,
      plaintext
    );

    return {
      version: 1,
      algorithm: "AES-256-GCM",
      nonce: toBase64(nonce),
      ciphertext: toBase64(
        new Uint8Array(ciphertext)
      )
    };
  } finally {
    plaintext.fill(0);
  }
}

export async function decryptDirectory(
  encrypted: EncryptedDirectory,
  vaultKey: CryptoKey
): Promise<DirectoryManifest> {
  if (
    encrypted.version !== 1 ||
    encrypted.algorithm !== "AES-256-GCM"
  ) {
    throw new Error("Ungültiges Verzeichnisformat");
  }

  const nonce = fromBase64(encrypted.nonce);
  const ciphertext = fromBase64(encrypted.ciphertext);

  if (
    nonce.length !== NONCE_LENGTH ||
    ciphertext.length < 16
  ) {
    throw new Error("Ungültige Datenlänge");
  }

  const plaintext = await crypto.subtle.decrypt(
    {
      name: ALGORITHM,
      iv: nonce,
      additionalData: AAD
    },
    vaultKey,
    toArrayBuffer(ciphertext)
  );

  try {
    const parsed: unknown = JSON.parse(
      new TextDecoder().decode(plaintext)
    );

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("version" in parsed) ||
      !("entries" in parsed) ||
      parsed.version !== 1 ||
      !Array.isArray(parsed.entries)
    ) {
      throw new Error("Ungültiger Verzeichnisinhalt");
    }

    return parsed as DirectoryManifest;
  } finally {
    new Uint8Array(plaintext).fill(0);
  }
}
