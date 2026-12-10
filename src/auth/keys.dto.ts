import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Тіло POST /keys */
export class CreateKeyDto {
  /** Ім'я або підпис ключа (необов'язково). Не мусить бути унікальним: людину впізнають за ключем, а не за ім'ям. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  name?: string;
}
