// Отримання ключа API самим користувачем і "хто я".
//
// POST /keys — ПУБЛІЧНИЙ: інакше новий користувач не зміг би отримати перший ключ.
//   Кожен новий ключ = нова порожня бібліотека. Ключ показується один раз,
//   у базі лишається тільки його SHA-256 хеш (як і для ключів, створених командою npm run keys).
//   Щоб ніхто не наробив тисячі ключів, діє ліміт: не більше KEYS_PER_HOUR нових ключів
//   за годину з однієї IP-адреси, понад ліміт → 429 і заголовок Retry-After.
//   Лічильник тримаємо в пам'яті: після перезапуску сервісу він обнуляється — для курсової цього досить.
//
// GET /me — потрібен ключ: показує, з яким ключем ви прийшли і скільки ігор у вашій бібліотеці.

import { Body, Controller, Get, HttpException, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { DatabaseService } from '../database/database.service';
import { createKey } from './api-keys.service';
import { KeyId } from './key-id.decorator';
import { CreateKeyDto } from './keys.dto';
import { Public } from './public.decorator';

const KEYS_PER_HOUR = 3;
const HOUR_MS = 60 * 60 * 1000;

@ApiTags('keys')
@Controller()
export class KeysController {
  constructor(private readonly database: DatabaseService) {}

  // IP-адреса → моменти (мс), коли з неї видавали ключі за останню годину
  private readonly issued = new Map<string, number[]>();

  @Public()
  @Post('keys')
  @ApiOperation({
    summary: `Get a new API key (public, no key needed). Each key has its own empty library. Max ${KEYS_PER_HOUR} keys per hour per IP`,
    security: [],
  })
  create(@Body() dto: CreateKeyDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const ip = req.ip ?? 'unknown'; // справжня IP клієнта (за Nginx — з X-Forwarded-For, див. trust proxy у main.ts)
    const now = Date.now();
    const recent = (this.issued.get(ip) ?? []).filter((t) => now - t < HOUR_MS);

    if (recent.length >= KEYS_PER_HOUR) {
      // Через скільки секунд звільниться найстаріший "слот"
      res.setHeader('Retry-After', String(Math.ceil((recent[0] + HOUR_MS - now) / 1000)));
      throw new HttpException('Too many keys requested from this IP, try again later', HttpStatus.TOO_MANY_REQUESTS);
    }

    const name = dto.name?.trim() || 'user';
    const { id, key } = createKey(this.database.db, name);
    recent.push(now);
    this.issued.set(ip, recent);

    return {
      id,
      name,
      key,
      note: 'Save this key now: it is shown only once and cannot be recovered. Send it in the X-API-Key header.',
    };
  }

  @Get('me')
  @ApiOperation({ summary: 'Who am I: your key id, name and library size' })
  me(@KeyId() keyId: number) {
    const db = this.database.db;
    const key = db.prepare('SELECT id, name, prefix, created_at AS createdAt FROM api_keys WHERE id = ?').get(keyId);
    const { games } = db.prepare('SELECT COUNT(*) AS games FROM games WHERE key_id = ?').get(keyId) as {
      games: number;
    };
    return { ...(key as object), games };
  }
}
