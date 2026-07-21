import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class SaveGradesDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  grade1?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  grade2?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  attendance?: number | null;

  @IsUUID()
  teacherDistributionId: string;
}