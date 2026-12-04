// Модуль службових ендпоінтів (/health, /version).

import { Module } from '@nestjs/common';
import { ServiceController } from './service.controller';

@Module({
  controllers: [ServiceController],
})
export class ServiceModule {}
