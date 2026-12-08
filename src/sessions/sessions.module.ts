import { Module } from '@nestjs/common';
import { GamesModule } from '../games/games.module';
import { SessionsController } from './sessions.controller';

@Module({
  imports: [GamesModule],
  controllers: [SessionsController],
})
export class SessionsModule {}
