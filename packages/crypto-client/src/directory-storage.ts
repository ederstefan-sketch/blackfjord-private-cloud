import {
  encryptDirectory,
  decryptDirectory,
  type EncryptedDirectory
} from "./directory-vault.js";

import type { DirectoryManifest } from "./directory-manager.js";

import { deleteStoredFile } from "./storage-client.js";

export interface DirectoryUploadResult {
  objectKey: string;
  size: number;
  sha256: string;
}

function apiUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

function authorization(token: string): HeadersInit {
  if (!token.trim()) {
    throw new Error("Supabase-Zugangstoken fehlt");
  }

  return { Authorization: `Bearer ${token}` };
}

async function responseError(response: Response): Promise<Error> {
  const message = await response.text().catch(() => "");

  try {
    const parsed = JSON.parse(message) as { error?: string };
    return new Error(parsed.error ?? `Storage-Fehler: ${response.status}`);
  } catch {
    return new Error(`Storage-Fehler: ${response.status}`);
  }
}

export async function uploadEncryptedDirectory(
  manifest: DirectoryManifest,
  vaultKey: CryptoKey,
  baseUrl: string,
  accessToken: string,
  capability: string
): Promise<DirectoryUploadResult> {
  const encrypted = await encryptDirectory(manifest, vaultKey);
  const payload = JSON.stringify(encrypted);

  const response = await fetch(apiUrl(baseUrl, "/objects"), {
    method: "POST",
    headers: {
      ...authorization(accessToken),
      "X-BF-Capability": capability,
      "Content-Type": "application/octet-stream",
      "Cache-Control": "no-store"
    },
    body: payload,
    cache: "no-store"
  });

  if (!response.ok) {
    throw await responseError(response);
  }

  const result = await response.json() as {
    id?: string;
    size?: number;
    sha256?: string;
  };

  if (
    typeof result.id !== "string" ||
    typeof result.size !== "number" ||
    typeof result.sha256 !== "string"
  ) {
    throw new Error("Ungültige Antwort des Storage-Servers");
  }

  return {
    objectKey: result.id,
    size: result.size,
    sha256: result.sha256
  };
}

export async function downloadEncryptedDirectory(
  objectKey: string,
  vaultKey: CryptoKey,
  baseUrl: string,
  accessToken: string,
  capability: string
): Promise<DirectoryManifest> {
  const response = await fetch(
    apiUrl(baseUrl, `/objects/${encodeURIComponent(objectKey)}`),
    {
      method: "GET",
      headers: {
        ...authorization(accessToken),
        "X-BF-Capability": capability
      },
      cache: "no-store"
    }
  );

  if (!response.ok) {
    throw await responseError(response);
  }

  let encrypted: EncryptedDirectory;

  try {
    encrypted = await response.json() as EncryptedDirectory;
  } catch {
    throw new Error("Ungültiges Verzeichnisformat vom Server");
  }

  return decryptDirectory(encrypted, vaultKey);
}

export async function deleteEncryptedDirectory(
  objectKey: string,
  baseUrl: string,
  accessToken: string,
  capability: string
): Promise<void> {
  await deleteStoredFile(objectKey, baseUrl, accessToken, capability);
}
