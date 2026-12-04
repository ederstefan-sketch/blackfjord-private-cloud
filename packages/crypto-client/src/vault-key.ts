const ALGORITHM = "AES-GCM";
const KEY_LENGTH = 256;
const NONCE_LENGTH = 12;

export type KeyPurpose =
  | "vault-password"
  | "vault-recovery"
  | "file";

export interface WrappedKey {
  version: 1;
  algorithm: "AES-256-GCM";
  purpose: KeyPurpose;
  nonce: Uint8Array;
  ciphertext: ArrayBuffer;
}

function additionalData(purpose: KeyPurpose): Uint8Array {
  return new TextEncoder().encode(
    `BLACKFJORD|KEY-WRAP|v1|${purpose}`
  );
}

export async function generateVaultKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    {
      name: ALGORITHM,
      length: KEY_LENGTH
    },
    true,
    ["encrypt", "decrypt"]
  );
}

export async function generateRecoveryKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    {
      name: ALGORITHM,
      length: KEY_LENGTH
    },
    true,
    ["encrypt", "decrypt"]
  );
}

export async function wrapCryptoKey(
  keyToWrap: CryptoKey,
  wrappingKey: CryptoKey,
  purpose: KeyPurpose
): Promise<WrappedKey> {
  const rawKey = new Uint8Array(
    await crypto.subtle.exportKey("raw", keyToWrap)
  );

  const nonce = crypto.getRandomValues(
    new Uint8Array(NONCE_LENGTH)
  );

  try {
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: ALGORITHM,
        iv: nonce,
        additionalData: additionalData(purpose)
      },
      wrappingKey,
      rawKey
    );

    return {
      version: 1,
      algorithm: "AES-256-GCM",
      purpose,
      nonce,
      ciphertext
    };
  } finally {
    rawKey.fill(0);
  }
}

export async function unwrapCryptoKey(
  wrapped: WrappedKey,
  wrappingKey: CryptoKey,
  expectedPurpose: KeyPurpose
): Promise<CryptoKey> {
  if (
    wrapped.version !== 1 ||
    wrapped.algorithm !== "AES-256-GCM" ||
    wrapped.purpose !== expectedPurpose ||
    wrapped.nonce.length !== NONCE_LENGTH
  ) {
    throw new Error("Ungültiges Schlüsselpaket");
  }

  const rawKey = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: ALGORITHM,
        iv: wrapped.nonce,
        additionalData: additionalData(expectedPurpose)
      },
      wrappingKey,
      wrapped.ciphertext
    )
  );

  try {
    if (rawKey.length !== 32) {
      throw new Error("Ungültige Schlüssellänge");
    }

    return await crypto.subtle.importKey(
      "raw",
      rawKey,
      { name: ALGORITHM },
      true,
      ["encrypt", "decrypt"]
    );
  } finally {
    rawKey.fill(0);
  }
}
