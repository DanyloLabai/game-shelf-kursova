// Декоратор параметра @KeyId(): дає контролеру id ключа API, з яким прийшов запит.
// Ключ уже перевірив і записав у req.apiKey глобальний ApiKeyGuard.
// Через цей id кожен ключ бачить і змінює ЛИШЕ свою бібліотеку.
// На публічних (@Public) ендпоінтах ключа немає — там цей декоратор не використовуємо.

import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export const KeyId = createParamDecorator((_data: unknown, ctx: ExecutionContext): number => {
  return ctx.switchToHttp().getRequest<Request>().apiKey!.id;
});
