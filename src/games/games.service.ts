// Логіка роботи з іграми: SQL-запити до таблиці games.
// Контролер лише приймає HTTP-запит і викликає ці методи.

import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { RawgService } from '../rawg/rawg.service';
import { CreateGameDto, ListGamesQuery, UpdateGameDto } from './games.dto';

// Рядок таблиці games так, як його повертає SQLite
interface GameRow {
  id: number;
  rawg_id: number | null;
  title: string;
  status: string;
  rating: number | null;
  platform: string | null;
  notes: string | null;
  released: string | null;
  genres: string; // JSON-рядок
  cover_url: string | null;
  metacritic: number | null;
  added_at: string;
  updated_at: string;
}

// Перетворення рядка БД у JSON для клієнта (camelCase, жанри як масив)
export function toGame(row: GameRow) {
  return {
    id: row.id,
    rawgId: row.rawg_id,
    title: row.title,
    status: row.status,
    rating: row.rating,
    platform: row.platform,
    notes: row.notes,
    released: row.released,
    genres: JSON.parse(row.genres) as { slug: string; name: string }[],
    coverUrl: row.cover_url,
    metacritic: row.metacritic,
    addedAt: row.added_at,
    updatedAt: row.updated_at,
  };
}

// Назви колонок для сортування. Беремо з білого списку, а НЕ підставляємо текст
// з запиту в SQL напряму — інакше була б SQL-ін'єкція.
const SORT_COLUMNS = {
  added: 'added_at',
  title: 'title COLLATE NOCASE',
  rating: 'rating',
  released: 'released',
} as const;

function slugify(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

@Injectable()
export class GamesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly rawg: RawgService,
  ) {}

  private get db() {
    return this.database.db;
  }

  list(query: ListGamesQuery) {
    const where: string[] = [];
    const params: Record<string, unknown> = {};

    if (query.status) {
      where.push('status = @status');
      params.status = query.status;
    }
    if (query.q) {
      where.push('title LIKE @q');
      params.q = `%${query.q}%`;
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const sort = SORT_COLUMNS[query.sort ?? 'added'];
    const order = query.order === 'asc' ? 'ASC' : 'DESC';
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;

    // Значення передаються як параметри (@status, @q), SQLite сам їх екранує
    const rows = this.db
      .prepare(
        `SELECT * FROM games ${whereSql}
         ORDER BY ${sort} ${order}, id DESC
         LIMIT ${limit} OFFSET ${offset}`,
      )
      .all(params) as GameRow[];
    const { total } = this.db
      .prepare(`SELECT COUNT(*) AS total FROM games ${whereSql}`)
      .get(params) as { total: number };

    return { total, limit, offset, items: rows.map(toGame) };
  }

  findRow(id: number): GameRow {
    const row = this.db.prepare('SELECT * FROM games WHERE id = ?').get(id) as GameRow | undefined;
    if (!row) throw new NotFoundException(`Game ${id} not found`);
    return row;
  }

  findOne(id: number) {
    return toGame(this.findRow(id));
  }

  async create(dto: CreateGameDto) {
    let data: {
      rawg_id: number | null;
      title: string;
      released: string | null;
      genres: { slug: string; name: string }[];
      cover_url: string | null;
      metacritic: number | null;
    };

    if (dto.rawgId) {
      // Чи немає вже цієї гри в бібліотеці?
      const existing = this.db.prepare('SELECT id FROM games WHERE rawg_id = ?').get(dto.rawgId) as
        | { id: number }
        | undefined;
      if (existing) {
        throw new ConflictException(`Game with rawgId ${dto.rawgId} already exists (id ${existing.id})`);
      }
      // Тягнемо дані з RAWG і зберігаємо (кешуємо) їх у своїй БД.
      // Якщо RAWG недоступний — RawgService кине 503, і гра не додасться.
      const g = await this.rawg.getGame(dto.rawgId);
      data = {
        rawg_id: g.rawgId,
        title: dto.title ?? g.title,
        released: g.released,
        genres: g.genres,
        cover_url: g.coverUrl,
        metacritic: g.metacritic,
      };
    } else {
      if (!dto.title) {
        throw new BadRequestException('Either rawgId or title is required');
      }
      data = {
        rawg_id: null,
        title: dto.title,
        released: dto.released ?? null,
        genres: (dto.genres ?? []).map((name) => ({ slug: slugify(name), name })),
        cover_url: null,
        metacritic: null,
      };
    }

    const result = this.db
      .prepare(
        `INSERT INTO games (rawg_id, title, status, rating, platform, notes, released, genres, cover_url, metacritic)
         VALUES (@rawg_id, @title, @status, @rating, @platform, @notes, @released, @genres, @cover_url, @metacritic)`,
      )
      .run({
        ...data,
        genres: JSON.stringify(data.genres),
        status: dto.status ?? 'backlog',
        rating: dto.rating ?? null,
        platform: dto.platform ?? null,
        notes: dto.notes ?? null,
      });

    return this.findOne(Number(result.lastInsertRowid));
  }

  update(id: number, dto: UpdateGameDto) {
    this.findRow(id); // 404, якщо гри немає

    // Оновлюємо лише ті поля, які клієнт передав
    const fields = (['title', 'status', 'rating', 'platform', 'notes'] as const).filter(
      (f) => dto[f] !== undefined,
    );
    if (fields.length === 0) {
      throw new BadRequestException('Nothing to update');
    }

    const setSql = fields.map((f) => `${f} = @${f}`).join(', ');
    this.db
      .prepare(`UPDATE games SET ${setSql}, updated_at = datetime('now') WHERE id = @id`)
      .run({ ...Object.fromEntries(fields.map((f) => [f, dto[f]])), id });

    return this.findOne(id);
  }

  remove(id: number) {
    this.findRow(id);
    // Сесії цієї гри видаляться автоматично (ON DELETE CASCADE)
    this.db.prepare('DELETE FROM games WHERE id = ?').run(id);
  }
}
