import { PickType } from '@nestjs/swagger';
import { PaginationDto } from '@utils/pagination';

export class FilterStudentGradeDto extends PickType(PaginationDto, [
  'page',
  'limit',
  'order',
  'search',
]) {}