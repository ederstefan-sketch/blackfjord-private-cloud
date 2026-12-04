import { derivePasswordKey } from "./password-kdf.js";
import {
  generateVaultKey,
  wrapCryptoKey,
  unwrapCryptoKey,
  type WrappedKey,
  type KeyPurpose
} from "./vault-key.js";
import {
  generateRecoveryCode,
  importRecoveryKey
} from "./recovery-key.js";

export interface PasswordVaultRecord {
  version: 1;
  kdf: "Argon2id";
  salt: string;
  wrappedVaultKey: {
    version: 1;
    algorithm: "AES-256-GCM";
    purpose: "vault-password";
    nonce: string;
    ciphertext: string;
  };
  wrappedRecoveryKey: {
    version: 1;
    algorithm: "AES-256-GCM";
    purpose: "vault-recovery";
    nonce: string;
    ciphertext: string;
  };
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

function serializePasswordKey(wrapped: WrappedKey): PasswordVaultRecord["wrappedVaultKey"] {
  if (wrapped.purpose !== "vault-password") {
    throw new Error("Falscher Passwort-Schlüsseltyp");
  }

  return {
    version: 1,
    algorithm: "AES-256-GCM",
    purpose: "vault-password",
    nonce: toBase64(wrapped.nonce),
    ciphertext: toBase64(new Uint8Array(wrapped.ciphertext))
  };
}

function serializeRecoveryKey(wrapped: WrappedKey): PasswordVaultRecord["wrappedRecoveryKey"] {
  if (wrapped.purpose !== "vault-recovery") {
    throw new Error("Falscher Recovery-Schlüsseltyp");
  }

  return {
    version: 1,
    algorithm: "AES-256-GCM",
    purpose: "vault-recovery",
    nonce: toBase64(wrapped.nonce),
    ciphertext: toBase64(new Uint8Array(wrapped.ciphertext))
  };
}

function deserializeWrappedKey(
  wrapped: PasswordVaultRecord["wrappedVaultKey"] |
    PasswordVaultRecord["wrappedRecoveryKey"]
): WrappedKey {
  const ciphertext = fromBase64(wrapped.ciphertext);

  return {
    version: wrapped.version,
    algorithm: wrapped.algorithm,
    purpose: wrapped.purpose,
    nonce: fromBase64(wrapped.nonce),
    ciphertext: ciphertext.buffer.slice(
      ciphertext.byteOffset,
      ciphertext.byteOffset + ciphertext.byteLength
    )
  };
}

export async function createPasswordVault(password: string): Promise<{
  vaultKey: CryptoKey;
  recoveryCode: string;
  record: PasswordVaultRecord;
}> {
  const vaultKey = await generateVaultKey();
  const passwordResult = await derivePasswordKey(password);

  const recoveryCode = await generateRecoveryCode();
  const recoveryKey = await importRecoveryKey(recoveryCode);

  const passwordWrapped = await wrapCryptoKey(
    vaultKey,
    passwordResult.key,
    "vault-password"
  );

  const recoveryWrapped = await wrapCryptoKey(
    vaultKey,
    recoveryKey,
    "vault-recovery"
  );

  const record: PasswordVaultRecord = {
    version: 1,
    kdf: "Argon2id",
    salt: toBase64(passwordResult.salt),
    wrappedVaultKey: serializePasswordKey(passwordWrapped),
    wrappedRecoveryKey: serializeRecoveryKey(recoveryWrapped)
  };

  return { vaultKey, recoveryCode, record };
}

export async function unlockPasswordVault(
  password: string,
  record: PasswordVaultRecord
): Promise<CryptoKey> {
  if (
    record.version !== 1 ||
    record.kdf !== "Argon2id"
  ) {
    throw new Error("Ungültiger Vault-Datensatz");
  }

  const salt = fromBase64(record.salt);
  const passwordResult = await derivePasswordKey(password, salt);

  return unwrapCryptoKey(
    deserializeWrappedKey(record.wrappedVaultKey),
    passwordResult.key,
    "vault-password"
  );
}

export async function unlockRecoveryVault(
  recoveryCode: string,
  record: PasswordVaultRecord
): Promise<CryptoKey> {
  if (record.version !== 1) {
    throw new Error("Ungültiger Vault-Datensatz");
  }

  const recoveryKey = await importRecoveryKey(recoveryCode);

  return unwrapCryptoKey(
    deserializeWrappedKey(record.wrappedRecoveryKey),
    recoveryKey,
    "vault-recovery"
  );
}
