const ALGORITHM = "AES-GCM";
const KEY_LENGTH = 256;
const NONCE_LENGTH = 12;

export interface EncryptedFile {
  version: 1;
  algorithm: "AES-256-GCM";
  nonce: Uint8Array;
  ciphertext: ArrayBuffer;
}

export async function generateFileKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    {
      name: ALGORITHM,
      length: KEY_LENGTH
    },
    true,
    ["encrypt", "decrypt"]
  );
}

export async function encryptFile(
  file: File,
  key: CryptoKey
): Promise<EncryptedFile> {
  const nonce = crypto.getRandomValues(
    new Uint8Array(NONCE_LENGTH)
  );

  const plaintext = await file.arrayBuffer();

  const ciphertext = await crypto.subtle.encrypt(
    {
      name: ALGORITHM,
      iv: nonce
    },
    key,
    plaintext
  );

  return {
    version: 1,
    algorithm: "AES-256-GCM",
    nonce,
    ciphertext
  };
}

export async function decryptFile(
  encrypted: EncryptedFile,
  key: CryptoKey,
  filename: string,
  mimeType: string
): Promise<File> {
  if (
    encrypted.version !== 1 ||
    encrypted.algorithm !== "AES-256-GCM" ||
    encrypted.nonce.length !== NONCE_LENGTH
  ) {
    throw new Error("Ungültiges Verschlüsselungsformat");
  }

  const plaintext = await crypto.subtle.decrypt(
    {
      name: ALGORITHM,
      iv: encrypted.nonce
    },
    key,
    encrypted.ciphertext
  );

  return new File([plaintext], filename, {
    type: mimeType
  });
}

export async function exportFileKey(
  key: CryptoKey
): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.exportKey("raw", key)
  );
}

export async function importFileKey(
  rawKey: Uint8Array
): Promise<CryptoKey> {
  if (rawKey.length !== 32) {
    throw new Error("Ungültige Schlüssellänge");
  }

  return crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: ALGORITHM },
    true,
    ["encrypt", "decrypt"]
  );
}
