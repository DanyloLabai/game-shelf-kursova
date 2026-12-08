// Декоратор @Public() позначає службові ендпоінти, яким ключ API не потрібен.
// Guard (api-key.guard.ts) читає цю позначку і пропускає такі запити.

import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
