import { Module } from '@nestjs/common';
import { RawgModule } from '../rawg/rawg.module';
import { StatsController } from './stats.controller';

@Module({
  imports: [RawgModule],
  controllers: [StatsController],
})
export class StatsModule {}
