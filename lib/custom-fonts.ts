export interface CustomFontEntry {
  id: string;
  name: string;
  cssFamily: string;
  bytes: Uint8Array;
  createdAt: number;
}

const DB_NAME = "forma-custom-fonts-v1";
const STORE_NAME = "fonts";
const registeredFaces = new Set<string>();

function openFontDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function registerCustomFontFace(entry: CustomFontEntry): Promise<boolean> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return false;
  if (registeredFaces.has(entry.cssFamily)) return true;
  try {
    const face = new FontFace(entry.cssFamily, entry.bytes.slice());
    await face.load();
    document.fonts.add(face);
    registeredFaces.add(entry.cssFamily);
    return true;
  } catch {
    return false;
  }
}

export async function loadCustomFonts(): Promise<CustomFontEntry[]> {
  const db = await openFontDb();
  if (!db) return [];
  const entries = await new Promise<CustomFontEntry[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        const normalized: CustomFontEntry[] = rows
          .filter((r: any) => r?.id && r?.name && r?.bytes)
          .map((r: any) => ({
            id: String(r.id),
            name: String(r.name),
            cssFamily: String(r.cssFamily || `FormaCustom_${r.id}`),
            bytes: r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes),
            createdAt: Number(r.createdAt) || Date.now()
          }));
        normalized.sort((a, b) => a.createdAt - b.createdAt);
        resolve(normalized);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  await Promise.all(entries.map((e) => registerCustomFontFace(e)));
  return entries;
}

export async function saveCustomFontFile(file: File): Promise<CustomFontEntry> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length < 128) {
    throw new Error("Geçerli bir TTF veya OTF yazı tipi dosyası değil.");
  }
  const cleanName = file.name
    .replace(/\.(ttf|otf|woff2?)$/i, "")
    .replace(/[_-]+/g, " ")
    .trim()
    .slice(0, 42) || "Özel Font";
  const id = `cf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const cssFamily = `FormaCustom_${id}`;
  const entry: CustomFontEntry = {
    id,
    name: cleanName,
    cssFamily,
    bytes,
    createdAt: Date.now()
  };

  const ok = await registerCustomFontFace(entry);
  if (!ok) {
    throw new Error("Yazı tipi tarayıcıda yüklenemedi. Lütfen geçerli bir .ttf veya .otf dosyası seç.");
  }

  const db = await openFontDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return entry;
}

export async function deleteCustomFont(id: string): Promise<void> {
  const db = await openFontDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
