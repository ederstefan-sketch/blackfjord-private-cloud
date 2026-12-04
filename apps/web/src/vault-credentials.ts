import type { PasswordVaultRecord } from "../../../packages/crypto-client/src/password-vault.js";

function getHeaders(
  publishableKey: string,
  accessToken: string
): HeadersInit {
  return {
    apikey: publishableKey,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json"
  };
}

function getEndpoint(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/vault_credentials`;
}

export async function loadVaultCredentials(
  supabaseUrl: string,
  publishableKey: string,
  accessToken: string
): Promise<PasswordVaultRecord | null> {
  const response = await fetch(
    `${getEndpoint(supabaseUrl)}?select=record&limit=1`,
    {
      headers: getHeaders(publishableKey, accessToken),
      cache: "no-store"
    }
  );

  if (!response.ok) {
    throw new Error("Tresor-Daten konnten nicht geladen werden.");
  }

  const rows = await response.json() as Array<{
    record?: PasswordVaultRecord;
  }>;

  return rows[0]?.record ?? null;
}

export async function createVaultCredentials(
  ownerId: string,
  record: PasswordVaultRecord,
  supabaseUrl: string,
  publishableKey: string,
  accessToken: string
): Promise<void> {
  const response = await fetch(getEndpoint(supabaseUrl), {
    method: "POST",
    headers: {
      ...getHeaders(publishableKey, accessToken),
      Prefer: "return=minimal"
    },
    body: JSON.stringify({
      owner_id: ownerId,
      record
    }),
    cache: "no-store"
  });

  if (response.status === 409) {
    throw new Error("Für diesen Benutzer existiert bereits ein Tresor.");
  }

  if (!response.ok) {
    throw new Error("Tresor konnte nicht gespeichert werden.");
  }
}
