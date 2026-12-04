import path from "node:path";
import { mkdir, chmod } from "node:fs/promises";
import { config } from "./config.js";

export async function initializeStorage(): Promise<void> {
  await mkdir(config.storageRoot, { recursive: true, mode: 0o700 });
  await chmod(config.storageRoot, 0o700);
}

export function getObjectPath(id: string): string {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(id)) throw new Error("Invalid object ID");

  return path.join(config.storageRoot, id.slice(0, 2), `${id}.blob`);
}

export async function ensureObjectDirectory(id: string): Promise<string> {
  const objectPath = getObjectPath(id);
  await mkdir(path.dirname(objectPath), { recursive: true, mode: 0o700 });
  return objectPath;
}
