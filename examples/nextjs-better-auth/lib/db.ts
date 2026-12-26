import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'example.sqlite');
db.exec(`
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS mail (id INTEGER PRIMARY KEY, recipient TEXT NOT NULL, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS note (id TEXT PRIMARY KEY, ownerId TEXT NOT NULL, text TEXT NOT NULL);
`);

/** Stands in for a mail provider. The gauntlet config reads this table. */
export const sendMail = (recipient: string, body: string) =>
  db.prepare('INSERT INTO mail (recipient, body) VALUES (?, ?)').run(recipient, body);
