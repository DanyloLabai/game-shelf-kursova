// Кореневий модуль: збирає всі частини застосунку разом.

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { GamesModule } from './games/games.module';
import { LogsController } from './logging/logs.controller';
import { RawgModule } from './rawg/rawg.module';
import { ServiceModule } from './service/service.module';
import { SessionsModule } from './sessions/sessions.module';
import { StatsModule } from './stats/stats.module';

@Module({
  imports: [
    // Читає файл .env у process.env; isGlobal — доступний у всіх модулях
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule, // SQLite
    AuthModule, // ключі API + rate limit
    ServiceModule, // службові: /, /health, /version
    GamesModule, // CRUD ігор
    RawgModule, // зовнішнє джерело: /search, /external/:rawgId
    SessionsModule, // ігрові сесії
    StatsModule, // /stats, /recommendations, /backlog/random
  ],
  controllers: [LogsController], // /logs
})
export class AppModule {}
