// Логіка роботи з іграми: SQL-запити до таблиці games.
// Контролер лише приймає HTTP-запит і викликає ці методи.

import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { RawgService } from '../rawg/rawg.service';
import { CreateGameDto, ListGamesQuery, UpdateGameDto } from './games.dto';

// Рядок таблиці games так, як його повертає SQLite
interface GameRow {
  id: number;
  key_id: number;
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

  // Усі методи приймають keyId — id ключа API з запиту.
  // Кожен SQL-запит фільтрується за key_id, тож чужі ігри не видно і не змінити.

  list(keyId: number, query: ListGamesQuery) {
    const where: string[] = ['key_id = @keyId'];
    const params: Record<string, unknown> = { keyId };

    if (query.status) {
      where.push('status = @status');
      params.status = query.status;
    }
    if (query.q) {
      where.push('title LIKE @q');
      params.q = `%${query.q}%`;
    }

    const whereSql = `WHERE ${where.join(' AND ')}`;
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

  findRow(keyId: number, id: number): GameRow {
    // Чужа гра для цього ключа "не існує" → 404 (не 403: не підказуємо, що такий id взагалі є)
    const row = this.db.prepare('SELECT * FROM games WHERE id = ? AND key_id = ?').get(id, keyId) as
      | GameRow
      | undefined;
    if (!row) throw new NotFoundException(`Game ${id} not found`);
    return row;
  }

  findOne(keyId: number, id: number) {
    return toGame(this.findRow(keyId, id));
  }

  async create(keyId: number, dto: CreateGameDto) {
    let data: {
      rawg_id: number | null;
      title: string;
      released: string | null;
      genres: { slug: string; name: string }[];
      cover_url: string | null;
      metacritic: number | null;
    };

    if (dto.rawgId) {
      // Чи немає вже цієї гри в ЦІЙ бібліотеці?
      const existing = this.db
        .prepare('SELECT id FROM games WHERE rawg_id = ? AND key_id = ?')
        .get(dto.rawgId, keyId) as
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
        `INSERT INTO games (key_id, rawg_id, title, status, rating, platform, notes, released, genres, cover_url, metacritic)
         VALUES (@key_id, @rawg_id, @title, @status, @rating, @platform, @notes, @released, @genres, @cover_url, @metacritic)`,
      )
      .run({
        ...data,
        key_id: keyId,
        genres: JSON.stringify(data.genres),
        status: dto.status ?? 'backlog',
        rating: dto.rating ?? null,
        platform: dto.platform ?? null,
        notes: dto.notes ?? null,
      });

    return this.findOne(keyId, Number(result.lastInsertRowid));
  }

  update(keyId: number, id: number, dto: UpdateGameDto) {
    this.findRow(keyId, id); // 404, якщо гри немає (або вона чужа)

    // Оновлюємо лише ті поля, які клієнт передав
    const fields = (['title', 'status', 'rating', 'platform', 'notes'] as const).filter(
      (f) => dto[f] !== undefined,
    );
    if (fields.length === 0) {
      throw new BadRequestException('Nothing to update');
    }

    const setSql = fields.map((f) => `${f} = @${f}`).join(', ');
    this.db
      .prepare(`UPDATE games SET ${setSql}, updated_at = datetime('now') WHERE id = @id AND key_id = @keyId`)
      .run({ ...Object.fromEntries(fields.map((f) => [f, dto[f]])), id, keyId });

    return this.findOne(keyId, id);
  }

  remove(keyId: number, id: number) {
    this.findRow(keyId, id);
    // Сесії цієї гри видаляться автоматично (ON DELETE CASCADE)
    this.db.prepare('DELETE FROM games WHERE id = ? AND key_id = ?').run(id, keyId);
  }
}
