// Аналітика по бібліотеці: статистика, рекомендації, випадкова гра з беклогу.
// Усе рахується лише по бібліотеці ключа, з яким прийшов запит (WHERE key_id = ...).

import { Controller, Get, NotFoundException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { KeyId } from '../auth/key-id.decorator';
import { DatabaseService } from '../database/database.service';
import { toGame } from '../games/games.service';
import { RawgService } from '../rawg/rawg.service';

@ApiTags('stats')
@Controller()
export class StatsController {
  constructor(
    private readonly database: DatabaseService,
    private readonly rawg: RawgService,
  ) {}

  private get db() {
    return this.database.db;
  }

  /** Жанри бібліотеки, від найчастішого. json_each розгортає JSON-масив жанрів у рядки. */
  private topGenres(keyId: number, limit: number) {
    return this.db
      .prepare(
        `SELECT json_extract(g.value, '$.slug') AS slug,
                json_extract(g.value, '$.name') AS name,
                COUNT(*) AS games
         FROM games, json_each(games.genres) AS g
         WHERE games.key_id = ?
         GROUP BY slug ORDER BY games DESC, name LIMIT ?`,
      )
      .all(keyId, limit) as { slug: string; name: string; games: number }[];
  }

  @Get('stats')
  @ApiOperation({ summary: 'Stats: games by status, play time, ratings, top genres' })
  stats(@KeyId() keyId: number) {
    const byStatus = Object.fromEntries(
      (
        this.db.prepare('SELECT status, COUNT(*) AS n FROM games WHERE key_id = ? GROUP BY status').all(keyId) as {
          status: string;
          n: number;
        }[]
      ).map((r) => [r.status, r.n]),
    );

    const games = this.db
      .prepare('SELECT COUNT(*) AS total, ROUND(AVG(rating), 2) AS avgRating FROM games WHERE key_id = ?')
      .get(keyId) as { total: number; avgRating: number | null };

    const sessions = this.db
      .prepare(
        `SELECT COUNT(*) AS count, COALESCE(SUM(sessions.minutes), 0) AS minutes
         FROM sessions JOIN games ON games.id = sessions.game_id WHERE games.key_id = ?`,
      )
      .get(keyId) as { count: number; minutes: number };

    const mostPlayed = this.db
      .prepare(
        `SELECT games.id, games.title, SUM(sessions.minutes) AS minutes
         FROM sessions JOIN games ON games.id = sessions.game_id
         WHERE games.key_id = ?
         GROUP BY games.id ORDER BY minutes DESC LIMIT 5`,
      )
      .all(keyId);

    // Хвилини гри за останні 30 днів
    const last30Days = this.db
      .prepare(
        `SELECT COALESCE(SUM(sessions.minutes), 0) AS minutes
         FROM sessions JOIN games ON games.id = sessions.game_id
         WHERE games.key_id = ? AND sessions.played_on >= date('now', '-30 days')`,
      )
      .get(keyId) as { minutes: number };

    return {
      totalGames: games.total,
      byStatus: {
        backlog: byStatus.backlog ?? 0,
        playing: byStatus.playing ?? 0,
        completed: byStatus.completed ?? 0,
        dropped: byStatus.dropped ?? 0,
      },
      averageRating: games.avgRating,
      sessions: sessions.count,
      totalHoursPlayed: Math.round((sessions.minutes / 60) * 10) / 10,
      hoursLast30Days: Math.round((last30Days.minutes / 60) * 10) / 10,
      mostPlayed,
      topGenres: this.topGenres(keyId, 5),
    };
  }

  @Get('recommendations')
  @ApiOperation({
    summary: 'Recommendations from RAWG by your favourite genres (excluding games you already have)',
  })
  async recommendations(@KeyId() keyId: number) {
    // Улюблені жанри = найчастіші серед ігор з оцінкою ≥ 7 або пройдених; якщо таких немає — серед усіх
    const liked = this.db
      .prepare(
        `SELECT json_extract(g.value, '$.slug') AS slug, COUNT(*) AS n
         FROM games, json_each(games.genres) AS g
         WHERE games.key_id = ? AND (games.rating >= 7 OR games.status = 'completed')
         GROUP BY slug ORDER BY n DESC LIMIT 3`,
      )
      .all(keyId) as { slug: string }[];
    const genres = (liked.length ? liked : this.topGenres(keyId, 3)).map((g) => g.slug);

    if (genres.length === 0) {
      throw new NotFoundException('Add some games with genres first — nothing to base recommendations on');
    }

    const candidates = await this.rawg.topInGenres(genres, 30);

    // Прибираємо ігри, які вже є в бібліотеці
    const owned = new Set(
      (
        this.db.prepare('SELECT rawg_id FROM games WHERE key_id = ? AND rawg_id IS NOT NULL').all(keyId) as {
          rawg_id: number;
        }[]
      ).map(
        (r) => r.rawg_id,
      ),
    );
    const items = candidates.filter((g) => !owned.has(g.rawgId)).slice(0, 10);

    return { basedOnGenres: genres, items };
  }

  @Get('backlog/random')
  @ApiOperation({ summary: 'Random game from the backlog: "what to play next?"' })
  randomBacklog(@KeyId() keyId: number) {
    const row = this.db
      .prepare("SELECT * FROM games WHERE key_id = ? AND status = 'backlog' ORDER BY RANDOM() LIMIT 1")
      .get(keyId);
    if (!row) throw new NotFoundException('Backlog is empty');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return toGame(row as any);
  }
}
