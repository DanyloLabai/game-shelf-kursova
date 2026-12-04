// Точка входу: створює Nest-застосунок і запускає HTTP-сервер.

import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { versionInfo } from './service/version';

async function bootstrap() {
  // Nest працює поверх Express (платформа @nestjs/platform-express)
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // За Nginx реальна IP-адреса клієнта приходить у заголовку X-Forwarded-For.
  // 'loopback' = довіряти цьому заголовку лише від проксі на 127.0.0.1 (наш Nginx).
  app.set('trust proxy', 'loopback');
  // Не розкриваємо, що всередині Express (заголовок X-Powered-By)
  app.disable('x-powered-by');

  const config = app.get(ConfigService);
  const port = Number(config.get('PORT')) || 3000;
  // 127.0.0.1 — сервер доступний лише з цієї ж машини.
  // Ззовні до нього потрапляють тільки через Nginx (HTTPS) — так безпечніше.
  const host = config.get<string>('HOST') || '127.0.0.1';

  await app.listen(port, host);
  console.log(
    `GameShelf ${versionInfo.version} (${versionInfo.git.short}) слухає http://${host}:${port}`,
  );
}

bootstrap();
