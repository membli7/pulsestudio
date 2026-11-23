import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

// Resolve the project root directory (two levels up from src)
const projectRoot = path.resolve(fileURLToPath(import.meta.url), '../../');
const dataDir = path.resolve(projectRoot, 'data');
// Ensure the data directory exists
mkdirSync(dataDir, { recursive: true });

/** @type {Map<string, import('better-sqlite3').Database>} */
const connections = new Map();

/**
 * Returns a cached SQLite connection for the given tenant.
 * Creates the database file on first use and ensures the schema exists.
 */
export function getDb(tenantId) {
  if (connections.has(tenantId)) return connections.get(tenantId);

  const dbPath = path.join(dataDir, `${tenantId}.sqlite`);
  const db = new Database(dbPath);
  // Enable WAL for better concurrency on the local dev server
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
      user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT,
      text TEXT,
      image_url TEXT,
      channel_id TEXT,
      status TEXT,
      due_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ideas (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      title TEXT,
      text TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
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
      conversation_id TEXT NOT NULL REFERENCES conversations(id),
      sender TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT,
      created_at TEXT NOT NULL
    );
  `);

  connections.set(tenantId, db);
  return db;
}
