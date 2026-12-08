import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** POST /games/:id/sessions */
export class CreateSessionDto {
  /** Скільки хвилин грав (1–1440) */
  @IsInt()
  @Min(1)
  @Max(1440)
  minutes: number;

  /** Дата YYYY-MM-DD (за замовчуванням — сьогодні) */
  @IsOptional()
  @IsDateString({ strict: true })
  playedOn?: string;

  /** Коротка нотатка про сесію */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
