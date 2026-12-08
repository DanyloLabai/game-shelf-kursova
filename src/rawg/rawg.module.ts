import { Module } from '@nestjs/common';
import { ExternalController } from './external.controller';
import { RawgService } from './rawg.service';

@Module({
  controllers: [ExternalController],
  providers: [RawgService],
  exports: [RawgService],
})
export class RawgModule {}
