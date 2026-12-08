// Відкриває файл бази SQLite і створює таблиці, якщо їх ще немає.
// Винесено в окрему функцію, щоб нею користувались і Nest-застосунок,
// і консольний скрипт для керування ключами (src/cli/keys.ts).

import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type DB = Database.Database;

// Схема БД. "IF NOT EXISTS" — безпечно виконувати при кожному запуску.
const SCHEMA = `
  -- Ключі API. Зберігаємо НЕ сам ключ, а його SHA-256 хеш:
  -- якщо файл бази вкрадуть, ключі з нього не дістати.
  CREATE TABLE IF NOT EXISTS api_keys (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    key_hash    TEXT    NOT NULL UNIQUE,
    prefix      TEXT    NOT NULL,              -- перші символи ключа, щоб відрізняти ключі в списку
    created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    revoked_at  TEXT                           -- NULL = ключ активний
  );

  -- Ігри в бібліотеці
  CREATE TABLE IF NOT EXISTS games (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    rawg_id     INTEGER UNIQUE,                -- id гри в RAWG (NULL, якщо додана вручну)
    title       TEXT    NOT NULL,
    status      TEXT    NOT NULL DEFAULT 'backlog'
                CHECK (status IN ('backlog', 'playing', 'completed', 'dropped')),
    rating      INTEGER CHECK (rating BETWEEN 1 AND 10),  -- особиста оцінка
    platform    TEXT,
    notes       TEXT,
    -- Кеш даних із RAWG: якщо RAWG недоступний, бібліотека все одно працює
    released    TEXT,
    genres      TEXT    NOT NULL DEFAULT '[]', -- JSON: [{"slug":"rpg","name":"RPG"}]
    cover_url   TEXT,
    metacritic  INTEGER,
    added_at    TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  -- Ігрові сесії: коли і скільки грав. Видалили гру → видаляться і її сесії (CASCADE).
  CREATE TABLE IF NOT EXISTS sessions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id     INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    played_on   TEXT    NOT NULL,              -- дата YYYY-MM-DD
    minutes     INTEGER NOT NULL CHECK (minutes > 0),
    note        TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_game ON sessions(game_id);

  -- Журнал запитів: хто (ключ), коли, до якого ендпоінта і з яким результатом
  CREATE TABLE IF NOT EXISTS request_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    key_id      INTEGER,                       -- NULL, якщо ключа не було або він неправильний
    key_name    TEXT,
    method      TEXT    NOT NULL,
    path        TEXT    NOT NULL,
    status      INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    ip          TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_logs_created ON request_logs(created_at);
`;

export function openDatabase(file = process.env.DB_PATH || 'data/gameshelf.db'): DB {
  const fullPath = resolve(file);
  mkdirSync(dirname(fullPath), { recursive: true }); // створити папку data/, якщо її немає

  const db = new Database(fullPath);
  db.pragma('journal_mode = WAL'); // читання не блокується записом
  db.pragma('foreign_keys = ON'); // у SQLite зовнішні ключі (і CASCADE) вмикаються вручну
  db.exec(SCHEMA);
  return db;
}
