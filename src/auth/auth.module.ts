// Реєструє глобальні guard-и (APP_GUARD) — вони спрацьовують для кожного запиту.
// ПОРЯДОК ВАЖЛИВИЙ: спочатку ApiKeyGuard (перевіряє ключ і записує req.apiKey),
// потім KeyThrottlerGuard (рахує запити за цим ключем).

import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApiKeyGuard } from './api-key.guard';
import { KeyThrottlerGuard } from './key-throttler.guard';
import { KeysController } from './keys.controller';

@Module({
  imports: [
    // Ліміт береться з .env: RATE_LIMIT запитів за RATE_WINDOW_SEC секунд (за замовч. 60 за 60 с)
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: (Number(config.get('RATE_WINDOW_SEC')) || 60) * 1000,
          limit: Number(config.get('RATE_LIMIT')) || 60,
        },
      ],
    }),
  ],
  controllers: [KeysController], // POST /keys, GET /me
  providers: [
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    { provide: APP_GUARD, useClass: KeyThrottlerGuard },
  ],
})
export class AuthModule {}
