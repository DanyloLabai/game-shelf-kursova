// Ігрові сесії: коли і скільки часу грав у конкретну гру.

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { KeyId } from '../auth/key-id.decorator';
import { DatabaseService } from '../database/database.service';
import { GamesService } from '../games/games.service';
import { CreateSessionDto } from './sessions.dto';

interface SessionRow {
  id: number;
  game_id: number;
  played_on: string;
  minutes: number;
  note: string | null;
  created_at: string;
}

const toSession = (r: SessionRow) => ({
  id: r.id,
  gameId: r.game_id,
  playedOn: r.played_on,
  minutes: r.minutes,
  note: r.note,
  createdAt: r.created_at,
});

@ApiTags('sessions')
@Controller()
export class SessionsController {
  constructor(
    private readonly database: DatabaseService,
    private readonly games: GamesService,
  ) {}

  @Post('games/:id/sessions')
  @ApiOperation({ summary: 'Log a play session for a game' })
  create(@KeyId() keyId: number, @Param('id', ParseIntPipe) gameId: number, @Body() dto: CreateSessionDto) {
    this.games.findRow(keyId, gameId); // 404, якщо гри немає (або вона з чужої бібліотеки)

    const playedOn = (dto.playedOn ?? new Date().toISOString()).slice(0, 10);
    const result = this.database.db
      .prepare('INSERT INTO sessions (game_id, played_on, minutes, note) VALUES (?, ?, ?, ?)')
      .run(gameId, playedOn, dto.minutes, dto.note ?? null);

    // Записав сесію гри "в планах" → логічно, що тепер у неї грають
    this.database.db
      .prepare("UPDATE games SET status = 'playing', updated_at = datetime('now') WHERE id = ? AND status = 'backlog'")
      .run(gameId);

    const row = this.database.db
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(result.lastInsertRowid) as SessionRow;
    return toSession(row);
  }

  @Get('games/:id/sessions')
  @ApiOperation({ summary: 'All sessions of a game and total time' })
  list(@KeyId() keyId: number, @Param('id', ParseIntPipe) gameId: number) {
    this.games.findRow(keyId, gameId);
    const rows = this.database.db
      .prepare('SELECT * FROM sessions WHERE game_id = ? ORDER BY played_on DESC, id DESC')
      .all(gameId) as SessionRow[];
    const totalMinutes = rows.reduce((sum, r) => sum + r.minutes, 0);
    return { gameId, count: rows.length, totalMinutes, items: rows.map(toSession) };
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a session' })
  remove(@KeyId() keyId: number, @Param('id', ParseIntPipe) id: number) {
    // Видаляємо лише сесію гри з бібліотеки цього ключа
    const result = this.database.db
      .prepare('DELETE FROM sessions WHERE id = ? AND game_id IN (SELECT id FROM games WHERE key_id = ?)')
      .run(id, keyId);
    if (result.changes === 0) throw new NotFoundException(`Session ${id} not found`);
  }
}
