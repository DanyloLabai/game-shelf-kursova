// Відкриває файл бази SQLite і створює таблиці, якщо їх ще немає.
// Винесено в окрему функцію, щоб нею користувались і Nest-застосунок,
// і консольний скрипт для керування ключами (src/cli/keys.ts).

import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type DB = Database.Database;

// Таблиця ігор окремо: її текст потрібен ще й для міграції старої бази (див. нижче).
// Кожна гра належить ОДНОМУ ключу API (key_id) — у кожного ключа своя бібліотека.
const GAMES_TABLE = `
  -- Ігри в бібліотеці. key_id — чия це бібліотека (власник ключа API)
  CREATE TABLE IF NOT EXISTS games (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    key_id      INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
    rawg_id     INTEGER,                       -- id гри в RAWG (NULL, якщо додана вручну)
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
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
    -- Одна й та сама гра RAWG може бути в різних бібліотеках, але в одній — лише раз
    UNIQUE (key_id, rawg_id)
  );`;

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

${GAMES_TABLE}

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
  migrateGamesToPerKey(db);
  db.exec('CREATE INDEX IF NOT EXISTS idx_games_key ON games(key_id)');
  return db;
}

// Міграція старої бази, створеної до "окремої бібліотеки на кожен ключ":
// у games не було колонки key_id, а rawg_id був унікальний на всю базу.
// SQLite не вміє змінити UNIQUE у наявній таблиці, тому таблицю перебудовуємо
// (стандартний спосіб із документації SQLite): створюємо нову → копіюємо дані →
// видаляємо стару → перейменовуємо нову. Усі старі ігри отримує НАЙПЕРШИЙ ключ
// (на сервері це ключ власника). Якщо колонка key_id уже є — нічого не робимо.
function migrateGamesToPerKey(db: DB) {
  const columns = db.prepare('PRAGMA table_info(games)').all() as { name: string }[];
  if (columns.some((c) => c.name === 'key_id')) return;

  const owner = db.prepare('SELECT id FROM api_keys ORDER BY id LIMIT 1').get() as { id: number } | undefined;
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM games').get() as { n: number };
  if (n > 0 && !owner) {
    throw new Error('Migration: there are games but no API keys to own them. Create a key first.');
  }

  // Поки перебудовуємо таблицю, вимикаємо перевірку зовнішніх ключів:
  // інакше DROP TABLE games через ON DELETE CASCADE видалив би всі сесії.
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(GAMES_TABLE.replace('IF NOT EXISTS games', 'games_new'));
      db.prepare(
        `INSERT INTO games_new (id, key_id, rawg_id, title, status, rating, platform, notes,
                               released, genres, cover_url, metacritic, added_at, updated_at)
         SELECT id, @owner, rawg_id, title, status, rating, platform, notes,
                released, genres, cover_url, metacritic, added_at, updated_at
         FROM games`,
      ).run({ owner: owner?.id ?? null });
      db.exec('DROP TABLE games');
      db.exec('ALTER TABLE games_new RENAME TO games');
      // Переконуємось, що всі сесії й далі посилаються на наявні ігри
      if ((db.pragma('foreign_key_check') as unknown[]).length > 0) {
        throw new Error('Migration: foreign key check failed');
      }
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
  console.log(`Database migrated: ${n} existing game(s) now belong to API key #${owner?.id ?? '-'}`);
}
