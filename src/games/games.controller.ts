// Ендпоінти CRUD для ігор у бібліотеці.

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateGameDto, ListGamesQuery, UpdateGameDto } from './games.dto';
import { GamesService } from './games.service';

@ApiTags('games')
@Controller('games')
export class GamesController {
  constructor(private readonly games: GamesService) {}

  @Get()
  @ApiOperation({ summary: 'List games in the library (filter, search, sort, pagination)' })
  list(@Query() query: ListGamesQuery) {
    return this.games.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Add a game: by rawgId (data from RAWG) or manually (title)' })
  create(@Body() dto: CreateGameDto) {
    return this.games.create(dto); // Nest для POST сам ставить статус 201 Created
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one game by id' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    // ParseIntPipe: "abc" замість числа → 400
    return this.games.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update status, rating, platform, notes or title' })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateGameDto) {
    return this.games.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204) // 204 No Content — успішно, тіла відповіді немає
  @ApiOperation({ summary: 'Delete a game (together with its sessions)' })
  remove(@Param('id', ParseIntPipe) id: number) {
    this.games.remove(id);
  }
}
