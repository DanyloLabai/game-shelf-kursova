// Обмеження частоти запитів (rate limit) ДЛЯ КОЖНОГО КЛЮЧА.
//
// Стандартний ThrottlerGuard рахує запити за IP-адресою і окремо для кожного ендпоінта.
// Ми перевизначаємо дві речі:
//   getTracker  — лічильник ведеться за id ключа API (публічні запити без ключа — за IP);
//   generateKey — один спільний лічильник на всі ендпоінти, а не окремий на кожен.
// Отже: "не більше N запитів за хвилину з одним ключем" — сумарно до всього API.
//
// Понад ліміт → 429 Too Many Requests і заголовок Retry-After (через скільки секунд можна знову).

import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class KeyThrottlerGuard extends ThrottlerGuard {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return req.apiKey ? `key:${req.apiKey.id}` : `ip:${req.ip}`;
  }

  // suffix = те, що повернув getTracker; name = назва ліміту ("default")
  protected generateKey(_context: ExecutionContext, suffix: string, name: string): string {
    return `${name}:${suffix}`;
  }
}
