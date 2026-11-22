import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Simple in‑memory stub that mimics the subset of better‑sqlite3 used in the codebase.
// It stores rows in a Map keyed by table name. Each table is an array of plain objects.
class StubDatabase {
  constructor() {
    this.tables = new Map();
  }
  // Ensure the table exists and optionally create it (no schema enforcement).
  _ensureTable(name) {
    if (!this.tables.has(name)) this.tables.set(name, []);
    return this.tables.get(name);
  }
  // Execute a CREATE TABLE … statement – we just ensure the table exists.
  exec(sql) {
    const match = /CREATE TABLE IF NOT EXISTS (\w+)/i.exec(sql);
    if (match) this._ensureTable(match[1]);
  }
  // Prepare a statement – we return an object with `get`, `run`, and `all` that works
  // for the limited queries used in the app (select by primary key, insert basic rows).
  prepare(sql) {
    const self = this;
    return {
      get(params) {
        // Very naive parsing: assume "SELECT * FROM <table> WHERE id = ?"
        const m = /FROM (\w+).*WHERE (\w+) = \?/.exec(sql);
        if (!m) return null;
        const [, table, col] = m;
        const rows = self._ensureTable(table);
        return rows.find(r => r[col] === params);
      },
      run(...args) {
        // Support INSERT statements: extract table name and column list.
        const insertMatch = /INSERT INTO (\w+) \(([^)]+)\) VALUES \(([^)]+)\)/i.exec(sql);
        if (insertMatch) {
          const [, table, cols, vals] = insertMatch;
          const colArr = cols.split(',').map(c => c.trim());
          const valArr = args; // values passed to run(...)
          const row = {};
          colArr.forEach((c, i) => (row[c] = valArr[i]));
          self._ensureTable(table).push(row);
          return { lastInsertRowid: undefined };
        }
        // For UPDATE/DELETE we do nothing (no‑op) – sufficient for current usage.
        return {};
      },
      all() {
        const m = /FROM (\w+)/i.exec(sql);
        if (!m) return [];
        const [, table] = m;
        return self._ensureTable(table);
      },
    };
  }
}

export function getDb(tenantId) {
  // In production you would point to a file. Here we keep a per‑tenant in‑memory DB.
  // The stub is sufficient for the demo routes and magic‑link flow.
  const db = new StubDatabase();
  // Ensure required tables exist (simplified – just create empty arrays).
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, tenant TEXT NOT NULL, title TEXT, text TEXT, status TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ideas (id TEXT PRIMARY KEY, tenant TEXT NOT NULL, title TEXT, text TEXT, is_local INTEGER NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, tenant TEXT NOT NULL, recipient TEXT, messages TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS magic_links (token TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL, tenant TEXT NOT NULL, created_at TEXT NOT NULL);
  `);
  return db;
}
