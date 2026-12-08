import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

/** Параметри GET /search?q=&limit= */
export class SearchQuery {
  /** Що шукати, напр. "witcher" */
  @IsString()
  @Length(2, 100)
  q: string;

  /** Скільки результатів (1–40, за замовчуванням 10) */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(40)
  limit?: number;
}
