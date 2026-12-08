// Перегляд журналу запитів через API (потрібен ключ).

import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { DatabaseService } from '../database/database.service';
import { LogsQuery } from './logs.dto';

@ApiTags('logs')
@Controller('logs')
export class LogsController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  @ApiOperation({ summary: 'Recent API requests: key, time, method, path, status' })
  list(@Query() query: LogsQuery, @Req() req: Request) {
    const limit = query.limit ?? 50;
    const mine = query.scope !== 'all';

    const rows = this.database.db
      .prepare(
        `SELECT created_at AS time, key_name AS key, method, path, status, duration_ms AS durationMs, ip
         FROM request_logs ${mine ? 'WHERE key_id = @keyId' : ''}
         ORDER BY id DESC LIMIT @limit`,
      )
      .all({ keyId: req.apiKey!.id, limit } as Record<string, unknown>);

    // Невелика зведена статистика за добу
    const summary = this.database.db
      .prepare(
        `SELECT COUNT(*) AS requests,
                SUM(status = 401) AS unauthorized,
                SUM(status = 429) AS rateLimited,
                SUM(status >= 500) AS serverErrors
         FROM request_logs WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')`,
      )
      .get();

    return { last24h: summary, items: rows };
  }
}
