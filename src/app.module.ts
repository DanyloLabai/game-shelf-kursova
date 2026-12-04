// Кореневий модуль: збирає всі частини застосунку разом.
// Кожна нова частина (ігри, сесії, статистика...) буде окремим модулем,
// який ми додаватимемо в imports.

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServiceModule } from './service/service.module';

@Module({
  imports: [
    // Читає файл .env у process.env; isGlobal — доступний у всіх модулях
    ConfigModule.forRoot({ isGlobal: true }),
    ServiceModule,
  ],
})
export class AppModule {}
