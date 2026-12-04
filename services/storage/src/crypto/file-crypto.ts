import {
  randomBytes,
  createCipheriv,
  createDecipheriv
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH = 32;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;
const MAGIC = Buffer.from("BF01", "ascii");

export interface EncryptedFile {
  fileKey: Buffer;
  encryptedData: Buffer;
}

function validateKey(key: Uint8Array): Buffer {
  const result = Buffer.from(key);

  if (result.length !== KEY_LENGTH) {
    throw new Error("File key must contain exactly 32 bytes");
  }

  return result;
}

export function generateFileKey(): Buffer {
  return randomBytes(KEY_LENGTH);
}

export function encryptFile(
  plaintext: Uint8Array,
  fileKey: Uint8Array = generateFileKey()
): EncryptedFile {
  const key = validateKey(fileKey);
  const nonce = randomBytes(NONCE_LENGTH);

  const cipher = createCipheriv(ALGORITHM, key, nonce);
  cipher.setAAD(MAGIC);

  const ciphertext = Buffer.concat([
    cipher.update(Buffer.from(plaintext)),
    cipher.final()
  ]);

  const tag = cipher.getAuthTag();

  const encryptedData = Buffer.concat([
    MAGIC,
    nonce,
    ciphertext,
    tag
  ]);

  return {
    fileKey: key,
    encryptedData
  };
}

export function decryptFile(
  encryptedData: Uint8Array,
  fileKey: Uint8Array
): Buffer {
  const key = validateKey(fileKey);
  const data = Buffer.from(encryptedData);

  const minimumLength = MAGIC.length + NONCE_LENGTH + TAG_LENGTH;

  if (data.length < minimumLength) {
    throw new Error("Encrypted file is incomplete");
  }

  if (!data.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("Unsupported encrypted file format");
  }

  const nonce = data.subarray(
    MAGIC.length,
    MAGIC.length + NONCE_LENGTH
  );

  const tag = data.subarray(data.length - TAG_LENGTH);
  const ciphertext = data.subarray(
    MAGIC.length + NONCE_LENGTH,
    data.length - TAG_LENGTH
  );

  const decipher = createDecipheriv(ALGORITHM, key, nonce);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);

  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final()
  ]);
}
