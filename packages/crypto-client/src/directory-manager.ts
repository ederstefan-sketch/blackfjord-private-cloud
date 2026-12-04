export interface DirectoryEntryBase {
  id: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface DirectoryFolder extends DirectoryEntryBase {
  kind: "folder";
}

export interface DirectoryFile extends DirectoryEntryBase {
  kind: "file";
  objectKey: string;
  mimeType: string;
  size: number;
}

export type DirectoryEntry = DirectoryFolder | DirectoryFile;

export interface DirectoryManifest {
  version: 1;
  entries: DirectoryEntry[];
}

function newId(): string {
  return crypto.randomUUID();
}

function timestamp(): string {
  return new Date().toISOString();
}

function validateName(name: string): string {
  const value = name.trim();

  if (
    !value ||
    value.length > 255 ||
    value === "." ||
    value === ".." ||
    /[/\\\0]/.test(value)
  ) {
    throw new Error("Ungültiger Datei- oder Ordnername");
  }

  return value;
}

function requireFolder(
  manifest: DirectoryManifest,
  folderId: string | null
): void {
  if (folderId === null) return;

  const folder = manifest.entries.find(
    entry => entry.id === folderId && entry.kind === "folder"
  );

  if (!folder) {
    throw new Error("Zielordner nicht gefunden");
  }
}

function ensureUniqueName(
  manifest: DirectoryManifest,
  name: string,
  parentId: string | null,
  excludeId?: string
): void {
  const duplicate = manifest.entries.some(entry =>
    entry.id !== excludeId &&
    entry.parentId === parentId &&
    entry.name.toLowerCase() === name.toLowerCase()
  );

  if (duplicate) {
    throw new Error("Ein Eintrag mit diesem Namen existiert bereits");
  }
}

function copyManifest(
  manifest: DirectoryManifest
): DirectoryManifest {
  if (manifest.version !== 1 || !Array.isArray(manifest.entries)) {
    throw new Error("Ungültiges Verzeichnisformat");
  }

  return {
    version: 1,
    entries: manifest.entries.map(entry => ({ ...entry }))
  };
}

export function createDirectory(): DirectoryManifest {
  return {
    version: 1,
    entries: []
  };
}

export function createFolder(
  manifest: DirectoryManifest,
  name: string,
  parentId: string | null = null
): DirectoryManifest {
  const result = copyManifest(manifest);
  const cleanName = validateName(name);

  requireFolder(result, parentId);
  ensureUniqueName(result, cleanName, parentId);

  const now = timestamp();

  result.entries.push({
    id: newId(),
    kind: "folder",
    parentId,
    name: cleanName,
    createdAt: now,
    updatedAt: now
  });

  return result;
}

export function registerFile(
  manifest: DirectoryManifest,
  input: {
    name: string;
    parentId: string | null;
    objectKey: string;
    mimeType: string;
    size: number;
  }
): DirectoryManifest {
  const result = copyManifest(manifest);
  const cleanName = validateName(input.name);

  requireFolder(result, input.parentId);
  ensureUniqueName(result, cleanName, input.parentId);

  if (
    !input.objectKey ||
    !input.mimeType ||
    !Number.isSafeInteger(input.size) ||
    input.size < 0
  ) {
    throw new Error("Ungültige Dateimetadaten");
  }

  if (result.entries.some(
    entry => entry.kind === "file" && entry.objectKey === input.objectKey
  )) {
    throw new Error("Speicherobjekt ist bereits registriert");
  }

  const now = timestamp();

  result.entries.push({
    id: newId(),
    kind: "file",
    parentId: input.parentId,
    name: cleanName,
    objectKey: input.objectKey,
    mimeType: input.mimeType,
    size: input.size,
    createdAt: now,
    updatedAt: now
  });

  return result;
}

export function renameEntry(
  manifest: DirectoryManifest,
  entryId: string,
  newName: string
): DirectoryManifest {
  const result = copyManifest(manifest);
  const entry = result.entries.find(item => item.id === entryId);

  if (!entry) throw new Error("Eintrag nicht gefunden");

  const cleanName = validateName(newName);

  ensureUniqueName(
    result,
    cleanName,
    entry.parentId,
    entry.id
  );

  entry.name = cleanName;
  entry.updatedAt = timestamp();

  return result;
}

export function moveEntry(
  manifest: DirectoryManifest,
  entryId: string,
  newParentId: string | null
): DirectoryManifest {
  const result = copyManifest(manifest);
  const entry = result.entries.find(item => item.id === entryId);

  if (!entry) throw new Error("Eintrag nicht gefunden");

  requireFolder(result, newParentId);

  if (entry.id === newParentId) {
    throw new Error("Ein Ordner kann nicht in sich selbst verschoben werden");
  }

  if (entry.kind === "folder" && newParentId !== null) {
    let currentId: string | null = newParentId;

    while (currentId !== null) {
      if (currentId === entry.id) {
        throw new Error("Ein Ordner kann nicht in seinen Unterordner verschoben werden");
      }

      const parent = result.entries.find(
        item => item.id === currentId && item.kind === "folder"
      );

      currentId = parent?.parentId ?? null;
    }
  }

  ensureUniqueName(
    result,
    entry.name,
    newParentId,
    entry.id
  );

  entry.parentId = newParentId;
  entry.updatedAt = timestamp();

  return result;
}

export function deleteEntry(
  manifest: DirectoryManifest,
  entryId: string
): DirectoryManifest {
  const result = copyManifest(manifest);
  const entry = result.entries.find(item => item.id === entryId);

  if (!entry) throw new Error("Eintrag nicht gefunden");

  if (entry.kind === "folder") {
    const hasChildren = result.entries.some(
      item => item.parentId === entryId
    );

    if (hasChildren) {
      throw new Error("Ordner ist nicht leer");
    }
  }

  result.entries = result.entries.filter(
    item => item.id !== entryId
  );

  return result;
}

export function listChildren(
  manifest: DirectoryManifest,
  parentId: string | null = null
): DirectoryEntry[] {
  return manifest.entries
    .filter(entry => entry.parentId === parentId)
    .sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === "folder" ? -1 : 1;
      }

      return a.name.localeCompare(b.name);
    })
    .map(entry => ({ ...entry }));
}
