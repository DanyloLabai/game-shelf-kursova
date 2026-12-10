// Точка входу: створює Nest-застосунок, налаштовує його і запускає HTTP-сервер.

import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { DatabaseService } from './database/database.service';
import { createRequestLogger, pruneLogs } from './logging/request-logger';
import { versionInfo } from './service/version';

async function bootstrap() {
  // Nest працює поверх Express (платформа @nestjs/platform-express)
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  // За Nginx реальна IP-адреса клієнта приходить у заголовку X-Forwarded-For.
  // 'loopback' = довіряти цьому заголовку лише від проксі на 127.0.0.1 (наш Nginx).
  app.set('trust proxy', 'loopback');
  // Не розкриваємо, що всередині Express (заголовок X-Powered-By)
  app.disable('x-powered-by');

  // 0) CORS. Сайт лежить на ІНШОМУ домені (danylo-labai...), ніж API (api.danylo-labai...).
  // Браузер дозволить сторінці читати відповіді API лише якщо API відповість заголовком
  // Access-Control-Allow-Origin з адресою сайту. Для запитів із X-API-Key браузер ще й
  // спершу шле "попередній" запит OPTIONS (preflight) — його теж обробляє enableCors.
  const corsOrigins = (config.get<string>('CORS_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigins, // лише перелічені сайти, а не "*"
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-API-Key'],
    exposedHeaders: ['Retry-After'], // щоб сайт міг показати "зачекайте N с" при 429
    maxAge: 600, // браузер кешує preflight на 10 хв
  });

  // 1) Логування запитів — підключаємо першим, щоб бачити всі запити
  const db = app.get(DatabaseService).db;
  pruneLogs(db, Number(config.get('LOG_RETENTION_DAYS')) || 30);
  app.use(createRequestLogger(db));

  // 2) Автоматична перевірка вхідних даних за DTO-класами
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // викинути поля, яких немає в DTO
      forbidNonWhitelisted: true, // ...і повідомити про них помилкою 400
      transform: true, // перетворити JSON у екземпляр DTO-класу
      transformOptions: { enableImplicitConversion: true }, // "10" з query → 10
    }),
  );

  // 3) Swagger / OpenAPI — карта ендпоінтів: /docs (UI) і /docs-json (специфікація)
  const swaggerConfig = new DocumentBuilder()
    .setTitle('GameShelf API')
    .setDescription(
      'Video game library: every API key has its own library. ' +
        'Get a key with POST /keys (no key needed), then click Authorize and paste it. ' +
        'All other endpoints except service ones require the X-API-Key header.',
    )
    .setVersion(`${versionInfo.version} (${versionInfo.git.short})`)
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-API-Key' }, 'api-key')
    .addSecurityRequirements('api-key')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs-json',
    swaggerOptions: { persistAuthorization: true }, // не просити ключ після кожного оновлення сторінки
  });

  // 4) Вебсайт (інтерфейс) — статичні файли з папки web/ за адресою /app/
  app.useStaticAssets(join(__dirname, '..', 'web'), { prefix: '/app/' });

  // Коректно закривати БД при зупинці (systemctl stop шле SIGTERM)
  app.enableShutdownHooks();

  const port = Number(config.get('PORT')) || 3000;
  // 127.0.0.1 — сервер доступний лише з цієї ж машини.
  // Ззовні до нього потрапляють тільки через Nginx (HTTPS) — так безпечніше.
  const host = config.get<string>('HOST') || '127.0.0.1';

  await app.listen(port, host);
  console.log(
    `GameShelf ${versionInfo.version} (${versionInfo.git.short}) listening on http://${host}:${port}  docs: /docs  site: /app/`,
  );
}

bootstrap();
