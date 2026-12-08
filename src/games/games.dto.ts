// DTO (Data Transfer Object) — опис того, що клієнт може надіслати.
// Декоратори class-validator перевіряють дані автоматично (глобальний ValidationPipe у main.ts):
// якщо щось не так — клієнт отримує 400 з поясненням, а код сервісу навіть не викликається.
// Плагін @nestjs/swagger (nest-cli.json) з цих класів сам будує схеми для /docs.

import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const GAME_STATUSES = ['backlog', 'playing', 'completed', 'dropped'] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

/** POST /games — додати гру: або за rawgId (дані підтягнуться з RAWG), або вручну з title */
export class CreateGameDto {
  /** id гри в RAWG (з GET /search). Якщо вказано — назва, жанри, обкладинка беруться з RAWG */
  @IsOptional()
  @IsInt()
  @Min(1)
  rawgId?: number;

  /** Назва гри (обов'язкова, якщо немає rawgId) */
  @IsOptional()
  @IsString()
  @Length(1, 200)
  title?: string;

  /** Статус: backlog (в планах), playing, completed, dropped */
  @IsOptional()
  @IsIn(GAME_STATUSES)
  status?: GameStatus;

  /** Особиста оцінка 1–10 */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  rating?: number;

  /** Платформа, на якій граєте (PC, PS5, Switch...) */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  platform?: string;

  /** Нотатки */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  /** Жанри (лише для ручного додавання), напр. ["RPG", "Action"] */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  genres?: string[];

  /** Дата виходу YYYY-MM-DD (лише для ручного додавання) */
  @IsOptional()
  @IsDateString()
  released?: string;
}

/** PATCH /games/:id — змінити лише передані поля */
export class UpdateGameDto {
  @IsOptional()
  @IsString()
  @Length(1, 200)
  title?: string;

  @IsOptional()
  @IsIn(GAME_STATUSES)
  status?: GameStatus;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  rating?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  platform?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

/** Параметри GET /games?status=&q=&sort=&order=&limit=&offset= */
export class ListGamesQuery {
  /** Фільтр за статусом */
  @IsOptional()
  @IsIn(GAME_STATUSES)
  status?: GameStatus;

  /** Пошук за назвою (частина слова) */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  /** Сортування */
  @IsOptional()
  @IsIn(['added', 'title', 'rating', 'released'])
  sort?: 'added' | 'title' | 'rating' | 'released';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  /** Скільки записів повернути (1–100, за замовчуванням 50) */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  /** Скільки записів пропустити (для сторінок) */
  @IsOptional()
  @IsInt()
  @Min(0)
  offset?: number;
}
