// Клієнт зовнішнього джерела даних — RAWG Video Games Database (https://rawg.io/apidocs).
//
// Що буде, якщо RAWG недоступний (немає ключа, немає мережі, RAWG лежить, таймаут):
//   → ендпоінти, яким RAWG потрібен (пошук, деталі, рекомендації, додавання за rawgId),
//     відповідають 503 Service Unavailable;
//   → решта API працює як звичайно, бо дані доданих ігор уже збережені в нашій БД.

import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// Скорочений опис гри, який ми віддаємо клієнту
export interface RawgGameSummary {
  rawgId: number;
  title: string;
  released: string | null;
  rawgRating: number | null; // середня оцінка користувачів RAWG (0–5)
  metacritic: number | null;
  coverUrl: string | null;
  genres: { slug: string; name: string }[];
  platforms: string[];
}

export interface RawgGameDetails extends RawgGameSummary {
  description: string | null;
  developers: string[];
  website: string | null;
  playtimeHours: number | null;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 хвилин
const TIMEOUT_MS = 8000;

@Injectable()
export class RawgService {
  private readonly logger = new Logger(RawgService.name);
  private readonly baseUrl: string;
  private readonly apiKey?: string;

  // Простий кеш у пам'яті: однаковий запит протягом 10 хв не йде в RAWG вдруге.
  // Економить ліміт безкоштовного ключа і пришвидшує відповіді.
  private readonly cache = new Map<string, { expires: number; data: unknown }>();

  constructor(config: ConfigService) {
    this.baseUrl = config.get('RAWG_BASE_URL') || 'https://api.rawg.io/api';
    this.apiKey = config.get('RAWG_API_KEY') || undefined;
  }

  // Спільний метод для всіх запитів до RAWG
  private async request<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
    if (!this.apiKey) {
      throw new ServiceUnavailableException('External source RAWG is not configured (no RAWG_API_KEY)');
    }

    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    const cacheKey = url.toString(); // ключ кешу — без нашого API-ключа RAWG
    url.searchParams.set('key', this.apiKey);

    const cached = this.cache.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.data as T;

    let res: Response;
    try {
      // fetch вбудований у Node.js 18+. AbortSignal.timeout обриває запит, якщо RAWG мовчить.
      res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      this.logger.warn(`RAWG unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('External source RAWG is unavailable');
    }

    if (res.status === 404) {
      throw new NotFoundException('Game not found in RAWG');
    }
    if (!res.ok) {
      this.logger.warn(`RAWG responded ${res.status} for ${path}`);
      throw new ServiceUnavailableException(`External source RAWG responded with ${res.status}`);
    }

    const data = (await res.json()) as T;
    this.cache.set(cacheKey, { expires: Date.now() + CACHE_TTL_MS, data });
    return data;
  }

  // Перетворення "сирої" відповіді RAWG у наш компактний формат
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private toSummary(g: any): RawgGameSummary {
    return {
      rawgId: g.id,
      title: g.name,
      released: g.released ?? null,
      rawgRating: g.rating ?? null,
      metacritic: g.metacritic ?? null,
      coverUrl: g.background_image ?? null,
      genres: (g.genres ?? []).map((x: { slug: string; name: string }) => ({ slug: x.slug, name: x.name })),
      platforms: (g.platforms ?? []).map((p: { platform: { name: string } }) => p.platform.name),
    };
  }

  async search(query: string, limit = 10): Promise<RawgGameSummary[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await this.request<{ results: any[] }>('/games', {
      search: query,
      search_precise: 'true', // точніший збіг назви, менше випадкових ігор
      page_size: Math.min(limit * 2, 40), // беремо із запасом, щоб було з чого вибрати найпопулярніші
    });
    // Сортуємо за популярністю: added — скільки користувачів RAWG додали гру до своєї бібліотеки
    return data.results
      .sort((a, b) => (b.added ?? 0) - (a.added ?? 0))
      .slice(0, limit)
      .map((g) => this.toSummary(g));
  }

  async getGame(rawgId: number): Promise<RawgGameDetails> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = await this.request<any>(`/games/${rawgId}`);
    return {
      ...this.toSummary(g),
      description: g.description_raw ?? null,
      developers: (g.developers ?? []).map((d: { name: string }) => d.name),
      website: g.website || null,
      playtimeHours: g.playtime ?? null,
    };
  }

  /** Популярні ігри з високими оцінками в заданих жанрах */
  async topInGenres(genreSlugs: string[], limit = 20): Promise<RawgGameSummary[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await this.request<{ results: any[] }>('/games', {
      genres: genreSlugs.join(','),
      ordering: '-metacritic',
      metacritic: '75,100',
      page_size: limit,
    });
    return data.results.map((g) => this.toSummary(g));
  }
}
