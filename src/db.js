import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

let DatabaseDriver;
try {
  const mod = await import('better-sqlite3');
  DatabaseDriver = mod.default || mod;
} catch {
  const { DatabaseSync } = await import('node:sqlite');
  DatabaseDriver = class NodeSqliteAdapter {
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
      };
    }
  };
}

// Resolve the project root directory
const projectRoot = path.resolve(fileURLToPath(import.meta.url), '../../');
const dataDir = path.resolve(projectRoot, 'data');


const connections = new Map();

/**
 * Returns a cached SQLite connection for the given tenant.
 * Creates the database file on first use and ensures the schema exists.
 */
export function getDb(tenantId = 'default') {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(tenantId)) throw new Error('Invalid workspace id');
  if (connections.has(tenantId)) return connections.get(tenantId);

  const inMemory = process.env.POPPY_TEST_MEMORY_DB === '1' && (Boolean(process.env.NODE_TEST_CONTEXT) || process.execArgv.includes('--test'));
  if (!inMemory) mkdirSync(dataDir, { recursive: true });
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
