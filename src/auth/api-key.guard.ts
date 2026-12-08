// Guard — це "охоронець", який Nest викликає ПЕРЕД кожним обробником запиту.
// Він зареєстрований глобально (див. auth.module.ts), тож перевіряє ВСІ ендпоінти:
//   - позначені @Public() → пропускає без ключа;
//   - інакше вимагає заголовок X-API-Key з дійсним ключем, інакше → 401.

import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { DatabaseService } from '../database/database.service';
import { findActiveKey } from './api-keys.service';
import { IS_PUBLIC } from './public.decorator';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    // Чи стоїть @Public() на методі або на всьому контролері?
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const key = req.header('x-api-key'); // назва заголовка не чутлива до регістру

    if (!key) {
      throw new UnauthorizedException('Missing X-API-Key header');
    }

    const apiKey = findActiveKey(this.database.db, key);
    if (!apiKey) {
      throw new UnauthorizedException('Invalid or revoked API key');
    }

    // Запам'ятовуємо, хто прийшов: це використають rate limit і логування
    req.apiKey = apiKey;
    return true;
  }
}
