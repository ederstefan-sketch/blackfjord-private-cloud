const KEY_LENGTH = 32;

export async function generateRecoveryCode(): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(KEY_LENGTH));

  try {
    return btoa(
      Array.from(bytes, byte => String.fromCharCode(byte)).join("")
    );
  } finally {
    bytes.fill(0);
  }
}

export async function importRecoveryKey(
  recoveryCode: string
): Promise<CryptoKey> {
  let binary: string;

  try {
    binary = atob(recoveryCode.trim());
  } catch {
    throw new Error("Ungültiger Wiederherstellungscode");
  }

  if (binary.length !== KEY_LENGTH) {
    throw new Error("Ungültige Länge des Wiederherstellungscodes");
  }

  const bytes = Uint8Array.from(
    binary,
    character => character.charCodeAt(0)
  );

  try {
    return await crypto.subtle.importKey(
      "raw",
      bytes,
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"]
    );
  } finally {
    bytes.fill(0);
  }
}
