// Службові ендпоінти: розповідають про сам сервіс, а не виконують його основну роботу.
// Вони ПУБЛІЧНІ (працюватимуть без X-API-Key) і не входять до 10 обов'язкових.

import { Controller, Get } from '@nestjs/common';
import { versionInfo } from './version';

@Controller()
export class ServiceController {
  // GET /health — чи живий сервіс. Зручно для перевірки після деплою.
  @Get('health')
  health() {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
    };
  }

  // GET /version — версія з package.json + git-хеш, визначений автоматично.
  // Nest сам перетворює повернений об'єкт у JSON-відповідь.
  @Get('version')
  version() {
    return versionInfo;
  }
}
