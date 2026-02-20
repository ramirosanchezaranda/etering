// ── IndexedDB persistence layer ──────────────────────
const DB_NAME = 'eterIng';
const DB_VERSION = 1;

let dbInstance = null;

function open() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;

      // Sessions store
      if (!db.objectStoreNames.contains('sessions')) {
        const sessions = db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
        sessions.createIndex('date', 'date');
      }

      // Vocabulary store
      if (!db.objectStoreNames.contains('vocabulary')) {
        const vocab = db.createObjectStore('vocabulary', { keyPath: 'word' });
        vocab.createIndex('dateAdded', 'dateAdded');
        vocab.createIndex('timesReviewed', 'timesReviewed');
      }

      // Frequent errors store
      if (!db.objectStoreNames.contains('errors')) {
        const errors = db.createObjectStore('errors', { keyPath: 'id', autoIncrement: true });
        errors.createIndex('category', 'category');
        errors.createIndex('date', 'date');
      }

      // User settings store
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    req.onsuccess = (e) => {
      dbInstance = e.target.result;
      resolve(dbInstance);
    };

    req.onerror = (e) => reject(e.target.error);
  });
}

// ── Generic helpers ───────────────────────────────────

async function getAll(storeName) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function put(storeName, data) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function add(storeName, data) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.add(data);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function get(storeName, key) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ── Specific DB operations ───────────────────────────

/** Save a completed session */
export async function saveSession(session) {
  return add('sessions', {
    ...session,
    date: new Date().toISOString(),
  });
}

/** Get all past sessions (for history) */
export async function getSessions() {
  return getAll('sessions');
}

/** Add or update vocabulary word */
export async function upsertWord(word, context, translation) {
  const existing = await get('vocabulary', word.toLowerCase());
  if (existing) {
    existing.timesReviewed += 1;
    existing.contexts.push(context);
    if (existing.contexts.length > 5) existing.contexts.shift();
    return put('vocabulary', existing);
  }
  return put('vocabulary', {
    word: word.toLowerCase(),
    context,
    translation,
    timesReviewed: 1,
    contexts: [context],
    dateAdded: new Date().toISOString(),
  });
}

/** Get all vocabulary */
export async function getVocabulary() {
  return getAll('vocabulary');
}

/** Save errors from a session */
export async function saveErrors(errors) {
  for (const err of errors) {
    await add('errors', {
      ...err,
      date: new Date().toISOString(),
    });
  }
}

/** Get all errors */
export async function getErrors() {
  return getAll('errors');
}

/** Save/retrieve user settings */
export async function setSetting(key, value) {
  return put('settings', { key, value });
}

export async function getSetting(key) {
  const result = await get('settings', key);
  return result?.value ?? null;
}
