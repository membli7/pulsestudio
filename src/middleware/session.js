// Session middleware using express-session and connect-sqlite3
import session from 'express-session';
import SQLiteStoreFactory from 'connect-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SQLiteStore = SQLiteStoreFactory(session);

export const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'fallback-secret',
  resave: false,
  saveUninitialized: false,
  store: new SQLiteStore({
    db: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/sessions.sqlite'),
    dir: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data'),
  }),
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 1 week
  },
});
