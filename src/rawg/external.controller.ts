// Ендпоінти, що звертаються до зовнішнього джерела RAWG "напряму" (без збереження в БД).

import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SearchQuery } from './rawg.dto';
import { RawgService } from './rawg.service';

@ApiTags('external (RAWG)')
@Controller()
export class ExternalController {
  constructor(private readonly rawg: RawgService) {}

  @Get('search')
  @ApiOperation({ summary: 'Search games in RAWG (to find a rawgId for POST /games)' })
  search(@Query() query: SearchQuery) {
    return this.rawg.search(query.q, query.limit);
  }

  @Get('external/:rawgId')
  @ApiOperation({ summary: 'Game details from RAWG' })
  details(@Param('rawgId', ParseIntPipe) rawgId: number) {
    return this.rawg.getGame(rawgId);
  }
}
