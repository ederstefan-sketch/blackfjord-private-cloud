export type StorageScope = "upload" | "read" | "delete";

export interface MeshNode {
  id: string;
  node_id: string;
  label: string;
  platform: string;
  status: string;
  total_bytes: number;
  used_bytes: number;
}

function apiUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}

export async function listMeshNodes(
  gatewayUrl: string,
  accessToken: string
): Promise<MeshNode[]> {
  const response = await fetch(apiUrl(gatewayUrl, "/v1/nodes"), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Gateway: Node-Übersicht nicht verfügbar (${response.status})`);
  }

  const result = await response.json() as { nodes?: MeshNode[] };
  return Array.isArray(result.nodes) ? result.nodes : [];
}

export async function requestStorageCapability(
  gatewayUrl: string,
  accessToken: string,
  nodeId: string,
  scope: StorageScope
): Promise<string> {
  const response = await fetch(apiUrl(gatewayUrl, "/v1/storage/authorize"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ nodeId, scope }),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Gateway-Berechtigung abgelehnt (${response.status})`);
  }

  const result = await response.json() as { capability?: string };

  if (typeof result.capability !== "string" || !result.capability) {
    throw new Error("Gateway hat keine gültige Speicherberechtigung geliefert");
  }

  return result.capability;
}
