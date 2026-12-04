import { argon2id } from "hash-wasm";

const SALT_LENGTH = 16;
const KEY_LENGTH = 32;

export interface PasswordKeyResult {
  key: CryptoKey;
  salt: Uint8Array;
}

export async function derivePasswordKey(
  password: string,
  salt?: Uint8Array
): Promise<PasswordKeyResult> {
  if (password.length < 12) {
    throw new Error("Passwort muss mindestens 12 Zeichen haben");
  }

  const actualSalt = salt
    ? new Uint8Array(salt)
    : crypto.getRandomValues(new Uint8Array(SALT_LENGTH));

  if (actualSalt.length !== SALT_LENGTH) {
    throw new Error("Ungültige Salt-Länge");
  }

  const derivedBytes = await argon2id({
    password,
    salt: actualSalt,
    parallelism: 1,
    iterations: 3,
    memorySize: 65536,
    hashLength: KEY_LENGTH,
    outputType: "binary"
  });

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      derivedBytes,
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"]
    );

    return {
      key,
      salt: actualSalt
    };
  } finally {
    derivedBytes.fill(0);
  }
}
