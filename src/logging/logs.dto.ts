import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Параметри GET /logs?limit= */
export class LogsQuery {
  /** Скільки останніх записів (1–200, за замовчуванням 50) */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
