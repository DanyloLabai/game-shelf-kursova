// Перегляд журналу запитів через API (потрібен ключ).
// Кожен ключ бачить ЛИШЕ свої запити: у чужих записах є IP-адреси інших людей.
// Повний журнал адміністратор дивиться на сервері: journalctl -u gameshelf.

import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { KeyId } from '../auth/key-id.decorator';
import { DatabaseService } from '../database/database.service';
import { LogsQuery } from './logs.dto';

@ApiTags('logs')
@Controller('logs')
export class LogsController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @ApiOperation({ summary: 'Your recent API requests: time, method, path, status' })
  list(@KeyId() keyId: number, @Query() query: LogsQuery) {
    const limit = query.limit ?? 50;

    const rows = this.database.db
      .prepare(
        `SELECT created_at AS time, key_name AS key, method, path, status, duration_ms AS durationMs, ip
         FROM request_logs WHERE key_id = @keyId
         ORDER BY id DESC LIMIT @limit`,
      )
      .all({ keyId, limit });

    // Невелика зведена статистика за добу (по цьому ключу)
    const summary = this.database.db
      .prepare(
        `SELECT COUNT(*) AS requests,
                SUM(status = 401) AS unauthorized,
                SUM(status = 429) AS rateLimited,
                SUM(status >= 500) AS serverErrors
         FROM request_logs
         WHERE key_id = ? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')`,
      )
      .get(keyId);

    return { last24h: summary, items: rows };
  }
}
