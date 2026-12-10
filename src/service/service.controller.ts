// Службові ендпоінти: розповідають про сам сервіс, а не виконують його основну роботу.
// Вони ПУБЛІЧНІ (працюють без X-API-Key) і не входять до 10 обов'язкових.

import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { versionInfo } from './version';

// @Public() на всьому контролері — усі його ендпоінти працюють без ключа
@Public()
@ApiTags('service (public, no key)')
@Controller()
export class ServiceController {
  @Get()
  @ApiOperation({ summary: 'What this service is and where to find the docs', security: [] })
  root() {
    return {
      name: 'GameShelf API',
      version: versionInfo.version,
      docs: '/docs',
      openapi: '/docs-json',
      site: '/app/',
      auth: 'Get a key with POST /keys, then send it in the X-API-Key header',
    };
  }

  // GET /author — хто зробив (вимога лабораторної: ендпоінт з ім'ям і групою)
  @Get('author')
  @ApiOperation({ summary: "Author: name and group", security: [] })
  author() {
    return {
      name: 'Labai Danylo Ihorovych',
      nameLatin: 'Labai Danylo',
      group: 'KISK-11',
      university: 'Lviv Polytechnic National University',
    };
  }

  // GET /health — чи живий сервіс. Зручно для перевірки після деплою.
  @Get('health')
  @ApiOperation({ summary: 'Is the service up', security: [] })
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
  @ApiOperation({ summary: 'App version and git commit hash', security: [] })
  version() {
    return versionInfo;
  }
}
