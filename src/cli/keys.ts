// Консольний скрипт для керування ключами API (запускає адміністратор на сервері).
//
//   npm run keys -- create "site"   → створити ключ і показати його (ОДИН раз!)
//   npm run keys -- list            → список ключів (без самих ключів)
//   npm run keys -- revoke 3        → відкликати ключ з id 3
//
// Користувачі можуть отримати ключ і самі (POST /keys, з лімітом за IP),
// а цей скрипт — для адміністратора: створити ключ вручну, переглянути список, відкликати.

import { openDatabase } from '../database/open-db';
import { createKey, listKeys, revokeKey } from '../auth/api-keys.service';

// Читаємо .env (там може бути DB_PATH), щоб працювати з тією ж базою, що й сервер.
// process.loadEnvFile вбудовано в Node.js 22; якщо файлу .env немає — не страшно.
try {
  process.loadEnvFile();
} catch {
  /* .env відсутній — беремо значення за замовчуванням */
}

const [command, arg] = process.argv.slice(2);
const db = openDatabase();

switch (command) {
  case 'create': {
    const name = arg || 'default';
    const { id, key } = createKey(db, name);
    console.log(`Created key #${id} ("${name}"). Save it now, it will not be shown again:`);
    console.log(key);
    break;
  }
  case 'list':
    console.table(listKeys(db));
    break;
  case 'revoke': {
    const ok = revokeKey(db, Number(arg));
    console.log(ok ? `Key #${arg} revoked` : `No active key #${arg} found`);
    break;
  }
  default:
    console.log('Usage: npm run keys -- create <name> | list | revoke <id>');
    process.exitCode = 1;
}

db.close();
