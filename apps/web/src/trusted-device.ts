const DATABASE = "blackfjord-vault-device";
const STORE = "trusted-devices";

type TrustedRecord = {
  userId: string;
  wrappingKey: CryptoKey;
  nonce: ArrayBuffer;
  ciphertext: ArrayBuffer;
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "userId" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getRecord(
  db: IDBDatabase,
  userId: string
): Promise<TrustedRecord | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readonly");
    const request = transaction.objectStore(STORE).get(userId);
    request.onsuccess = () => resolve(request.result as TrustedRecord | undefined);
    request.onerror = () => reject(request.error);
  });
}

function saveRecord(db: IDBDatabase, record: TrustedRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

const additionalData = (userId: string) =>
  new TextEncoder().encode(`BLACKFJORD|TRUSTED-DEVICE|v1|${userId}`);

export async function trustCurrentDevice(
  userId: string,
  vaultKey: CryptoKey
): Promise<void> {
  const db = await openDatabase();

  try {
    const rawKey = new Uint8Array(
      await crypto.subtle.exportKey("raw", vaultKey)
    );

    try {
      const wrappingKey = await crypto.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );

      const nonce = crypto.getRandomValues(new Uint8Array(12));

      const ciphertext = await crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv: nonce,
          additionalData: additionalData(userId)
        },
        wrappingKey,
        rawKey
      );

      await saveRecord(db, {
        userId,
        wrappingKey,
        nonce: nonce.buffer.slice(
          nonce.byteOffset,
          nonce.byteOffset + nonce.byteLength
        ),
        ciphertext
      });
    } finally {
      rawKey.fill(0);
    }
  } finally {
    db.close();
  }
}

export async function unlockTrustedDevice(
  userId: string
): Promise<CryptoKey | null> {
  const db = await openDatabase();

  try {
    const record = await getRecord(db, userId);
    if (!record) return null;

    const rawKey = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: record.nonce,
          additionalData: additionalData(userId)
        },
        record.wrappingKey,
        record.ciphertext
      )
    );

    try {
      if (rawKey.length !== 32) {
        throw new Error("Ungültiger Geräteschlüssel.");
      }

      return await crypto.subtle.importKey(
        "raw",
        rawKey,
        { name: "AES-GCM" },
        true,
        ["encrypt", "decrypt"]
      );
    } finally {
      rawKey.fill(0);
    }
  } finally {
    db.close();
  }
}

export async function forgetTrustedDevice(userId: string): Promise<void> {
  const db = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).delete(userId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
