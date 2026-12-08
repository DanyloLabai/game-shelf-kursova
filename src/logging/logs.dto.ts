import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

/** Параметри GET /logs?limit=&scope= */
export class LogsQuery {
  /** Скільки останніх записів (1–200, за замовчуванням 50) */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  /** mine — лише запити з вашим ключем; all — усі */
  @IsOptional()
  @IsIn(['mine', 'all'])
  scope?: 'mine' | 'all';
}
