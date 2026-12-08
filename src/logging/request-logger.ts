// Логування запитів: хто (який ключ), коли, до якого ендпоінта і з яким результатом.
//
// Це звичайний Express-middleware, підключений у main.ts ДО всього іншого.
// Сам запис робимо на подію 'finish' (відповідь уже відправлена) — тому в лог
// потрапляють і відхилені запити: 401 (без ключа), 429 (ліміт), 404, 503...
// На момент 'finish' ApiKeyGuard уже заповнив req.apiKey, якщо ключ був правильний.

import { Logger } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { DB } from '../database/open-db';

// Статика сайту і Swagger UI — це не виклики API, їх не логуємо
const SKIP_PREFIXES = ['/app', '/docs', '/favicon.ico'];

export function createRequestLogger(db: DB) {
  const logger = new Logger('HTTP');
  const insert = db.prepare(
    `INSERT INTO request_logs (key_id, key_name, method, path, status, duration_ms, ip)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  return (req: Request, res: Response, next: NextFunction) => {
    // OPTIONS — службові CORS-запити браузера (preflight), не справжні виклики API
    if (req.method === 'OPTIONS' || SKIP_PREFIXES.some((p) => req.path.startsWith(p))) return next();

    const started = process.hrtime.bigint();

    res.on('finish', () => {
      const ms = Number((process.hrtime.bigint() - started) / 1_000_000n);
      const path = req.originalUrl.slice(0, 500);
      insert.run(req.apiKey?.id ?? null, req.apiKey?.name ?? null, req.method, path, res.statusCode, ms, req.ip);
      logger.log(`${req.apiKey?.name ?? '-'} ${req.method} ${path} ${res.statusCode} ${ms}ms`);
    });

    next();
  };
}

/** Видаляє записи журналу, старші за N днів (щоб база не росла безкінечно) */
export function pruneLogs(db: DB, days: number) {
  db.prepare(`DELETE FROM request_logs WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)`).run(
    `-${days} days`,
  );
}
