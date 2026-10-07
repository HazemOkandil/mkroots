// Direct database access for test fixtures only (never for assertions about behaviour the API should show).
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

export function withDb(dataDir, fn) {
  const db = new DatabaseSync(path.join(dataDir, 'dentflow.db'));
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    return fn(db);
  } finally { db.close(); }
}
