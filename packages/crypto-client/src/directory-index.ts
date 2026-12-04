export interface DirectoryPointer {
  ownerId: string;
  objectKey: string;
  updatedAt: string;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function endpoint(
  supabaseUrl: string,
  query: string
): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/vault_directory_index${query}`;
}

function headers(
  publishableKey: string,
  accessToken: string,
  extra: Record<string, string> = {}
): HeadersInit {
  if (!publishableKey.trim() || !accessToken.trim()) {
    throw new Error("Supabase-Zugangsdaten fehlen");
  }

  return {
    apikey: publishableKey,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    ...extra
  };
}

async function checkResponse(response: Response): Promise<void> {
  if (response.ok) return;

  const message = await response.text().catch(() => "");
  throw new Error(
    message || `Supabase-Fehler: ${response.status}`
  );
}

export async function saveDirectoryPointer(
  ownerId: string,
  objectKey: string,
  supabaseUrl: string,
  publishableKey: string,
  accessToken: string
): Promise<DirectoryPointer> {
  if (!isUuid(ownerId) || !isUuid(objectKey)) {
    throw new Error("Ungültige Benutzer- oder Objekt-ID");
  }

  const response = await fetch(
    endpoint(supabaseUrl, "?on_conflict=owner_id"),
    {
      method: "POST",
      headers: headers(publishableKey, accessToken, {
        Prefer: "resolution=merge-duplicates,return=representation"
      }),
      body: JSON.stringify({
        owner_id: ownerId,
        object_key: objectKey,
        updated_at: new Date().toISOString()
      }),
      cache: "no-store"
    }
  );

  await checkResponse(response);

  const rows = await response.json() as Array<{
    owner_id?: string;
    object_key?: string;
    updated_at?: string;
  }>;

  const row = rows[0];

  if (
    !row ||
    row.owner_id !== ownerId ||
    row.object_key !== objectKey ||
    typeof row.updated_at !== "string"
  ) {
    throw new Error("Supabase hat keinen gültigen Verzeichnis-Verweis zurückgegeben");
  }

  return {
    ownerId: row.owner_id,
    objectKey: row.object_key,
    updatedAt: row.updated_at
  };
}

export async function getDirectoryPointer(
  ownerId: string,
  supabaseUrl: string,
  publishableKey: string,
  accessToken: string
): Promise<DirectoryPointer | null> {
  if (!isUuid(ownerId)) {
    throw new Error("Ungültige Benutzer-ID");
  }

  const query =
    `?select=owner_id,object_key,updated_at&owner_id=eq.${encodeURIComponent(ownerId)}`;

  const response = await fetch(endpoint(supabaseUrl, query), {
    method: "GET",
    headers: headers(publishableKey, accessToken),
    cache: "no-store"
  });

  await checkResponse(response);

  const rows = await response.json() as Array<{
    owner_id?: string;
    object_key?: string;
    updated_at?: string;
  }>;

  if (rows.length === 0) return null;

  const row = rows[0];

  if (
    !row ||
    typeof row.owner_id !== "string" ||
    typeof row.object_key !== "string" ||
    typeof row.updated_at !== "string"
  ) {
    throw new Error("Ungültiger Verzeichnis-Verweis in Supabase");
  }

  return {
    ownerId: row.owner_id,
    objectKey: row.object_key,
    updatedAt: row.updated_at
  };
}

export async function deleteDirectoryPointer(
  ownerId: string,
  supabaseUrl: string,
  publishableKey: string,
  accessToken: string
): Promise<void> {
  if (!isUuid(ownerId)) {
    throw new Error("Ungültige Benutzer-ID");
  }

  const query =
    `?owner_id=eq.${encodeURIComponent(ownerId)}`;

  const response = await fetch(endpoint(supabaseUrl, query), {
    method: "DELETE",
    headers: headers(publishableKey, accessToken, {
      Prefer: "return=minimal"
    }),
    cache: "no-store"
  });

  await checkResponse(response);
}
