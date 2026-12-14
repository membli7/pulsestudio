import path from 'node:path';
import { ensureDataOwnership, testMemoryDatabase } from './storage/ownership.js';

let DatabaseDriver;
try {
  const mod = await import('better-sqlite3');
  DatabaseDriver = mod.default || mod;
} catch {
  const { DatabaseSync } = await import('node:sqlite');
  DatabaseDriver = class NodeSqliteAdapter {
    close() { this.db.close(); }
    constructor(filePath) {
      this.db = new DatabaseSync(filePath);
    }
    pragma(str) {
      try {
        this.db.exec(`PRAGMA ${str}`);
      } catch {
        // pragma fallback
      }
    }
    exec(sql) {
      return this.db.exec(sql);
    }
    prepare(sql) {
      const stmt = this.db.prepare(sql);
      return {
        run: (...args) => stmt.run(...args),
        get: (...args) => stmt.get(...args),
        all: (...args) => stmt.all(...args),
        iterate: (...args) => stmt.iterate(...args),
      };
    }
  };
}

const connections = new Map();
const leases = new Map();

// Only hosted companion workspaces can be evicted. Desktop approvals live
// across requests, and closing a test memory database would destroy its data.
export function leaseWorkspace(id, hosted) {
  if (!hosted || testMemoryDatabase()) return { db: getDb(id) };
  if (!leases.has(id) && leases.size >= 16) {
    const idle = [...leases].find(([, active]) => !active);
    if (!idle) throw Object.assign(new Error('All workspace connections are busy.'), { status: 503 });
    connections.get(idle[0]).close();
    connections.delete(idle[0]);
    leases.delete(idle[0]);
  }
  const db = getDb(id);
  const active = leases.get(id) || 0;
  leases.delete(id);
  leases.set(id, active + 1);
  return { db, release: () => leases.set(id, leases.get(id) - 1) };
}

/**
 * Returns a cached SQLite connection for the given tenant.
 * Creates the database file on first use and ensures the schema exists.
 */
export function getDb(tenantId = 'default') {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(tenantId)) throw new Error('Invalid workspace id');
  if (connections.has(tenantId)) return connections.get(tenantId);

  const inMemory = testMemoryDatabase();
  const dataDir = ensureDataOwnership();
  const dbPath = inMemory ? ':memory:' : path.join(dataDir, `${tenantId}.sqlite`);
  const db = new DatabaseDriver(dbPath);
  db.pragma('journal_mode = WAL');

  // Initialise schema if this is a fresh DB
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS magic_links (
      token TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      expires INTEGER NOT NULL,
      tenant TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT,
      text TEXT,
      image_url TEXT,
      channel_id TEXT,
      platform TEXT,
      status TEXT,
      publish_status TEXT,
      publish_error TEXT,
      published_at TEXT,
      due_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS ideas (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT,
      text TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      recipient TEXT,
      handle TEXT,
      channel TEXT,
      channel_type TEXT,
      unread INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      service TEXT NOT NULL,
      platform TEXT NOT NULL,
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      avatar TEXT,
      status TEXT NOT NULL DEFAULT 'connected',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  connections.set(tenantId, db);
  return db;
}
