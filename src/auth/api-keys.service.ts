// Робота з ключами API: створення, перевірка, список, відкликання.
// Сам ключ показується ОДИН раз при створенні, у базі лежить лише його SHA-256 хеш.

import { createHash, randomBytes } from 'node:crypto';
import { DB } from '../database/open-db';

export interface ApiKeyInfo {
  id: number;
  name: string;
}

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

// Функції приймають об'єкт бази як параметр, тому їх можна викликати
// і з Nest (через DatabaseService), і з консольного скрипта.

export function createKey(db: DB, name: string): { id: number; key: string } {
  // 32 випадкові байти → ~43 символи base64url. Префікс gs_ — щоб ключ було легко впізнати.
  const key = 'gs_' + randomBytes(32).toString('base64url');
  const result = db
    .prepare('INSERT INTO api_keys (name, key_hash, prefix) VALUES (?, ?, ?)')
    .run(name, hashKey(key), key.slice(0, 7));
  return { id: Number(result.lastInsertRowid), key };
}

export function findActiveKey(db: DB, key: string): ApiKeyInfo | undefined {
  // Шукаємо за хешем: порівнюємо хеш отриманого ключа з хешами в базі
  return db
    .prepare('SELECT id, name FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL')
    .get(hashKey(key)) as ApiKeyInfo | undefined;
}

export function listKeys(db: DB) {
  return db
    .prepare('SELECT id, name, prefix, created_at, revoked_at FROM api_keys ORDER BY id')
    .all();
}

export function revokeKey(db: DB, id: number): boolean {
  const result = db
    .prepare("UPDATE api_keys SET revoked_at = datetime('now') WHERE id = ? AND revoked_at IS NULL")
    .run(id);
  return result.changes > 0;
}
