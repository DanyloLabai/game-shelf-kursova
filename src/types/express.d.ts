// Додаємо до типу Request з Express поле apiKey,
// яке заповнює ApiKeyGuard після успішної перевірки ключа.

import { ApiKeyInfo } from '../auth/api-keys.service';

declare global {
  namespace Express {
    interface Request {
      apiKey?: ApiKeyInfo;
    }
  }
}

export {};
