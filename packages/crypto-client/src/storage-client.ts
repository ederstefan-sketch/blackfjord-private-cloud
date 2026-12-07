import {
  encryptFileForVault,
  decryptFileFromVault
} from "./file-vault.js";

import {
  serializeEncryptedFile,
  deserializeEncryptedFile
} from "./storage-format.js";

export interface StorageUploadResult {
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

  return {
    Authorization: `Bearer ${token}`
  };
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

export async function uploadEncryptedFile(
  file: File,
  vaultKey: CryptoKey,
  baseUrl: string,
  accessToken: string,
  capability: string
): Promise<StorageUploadResult> {
  const encrypted = await encryptFileForVault(file, vaultKey);
  const stored = await serializeEncryptedFile(encrypted);

  const payload = JSON.stringify(stored);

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

export async function downloadEncryptedFile(
  objectKey: string,
  vaultKey: CryptoKey,
  filename: string,
  mimeType: string,
  baseUrl: string,
  accessToken: string,
  capability: string
): Promise<File> {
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

  const payload = await response.text();

  let stored;

  try {
    stored = JSON.parse(payload);
  } catch {
    throw new Error("Ungültiges Speicherformat vom Server");
  }

  const encrypted = await deserializeEncryptedFile(stored);

  return decryptFileFromVault(
    encrypted,
    vaultKey,
    filename,
    mimeType
  );
}

export async function deleteStoredFile(
  objectKey: string,
  baseUrl: string,
  accessToken: string,
  capability: string
): Promise<void> {
  const response = await fetch(
    apiUrl(baseUrl, `/objects/${encodeURIComponent(objectKey)}`),
    {
      method: "DELETE",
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
}
