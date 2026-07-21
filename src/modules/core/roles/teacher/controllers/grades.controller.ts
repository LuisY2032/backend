import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth, Roles } from '@auth/decorators';
import { RoleEnum } from '@auth/enums';
import { ResponseHttpInterface } from '@utils/interfaces';
import { FilterStudentGradeDto, SaveGradesDto } from '@modules/core/roles/teacher/dto/grade';
import { GradesService } from '@modules/core/roles/teacher/services';

@ApiTags('Teacher Grades')
@Auth()
@Controller('core/teacher/grades')
export class GradesController {
  constructor(private readonly service: GradesService) {}

  @ApiOperation({ summary: 'Find students by teacher distribution' })
  @Get(':teacherDistributionId/students')
  @Roles(RoleEnum.teacher)
  async findStudentsByTeacherDistribution(
    @Param('teacherDistributionId', ParseUUIDPipe) teacherDistributionId: string,
    @Query() params: FilterStudentGradeDto,
  ): Promise<ResponseHttpInterface> {
    const response = await this.service.findStudentsByTeacherDistribution(
      teacherDistributionId,
      params,
    );

    return {
      data: response.data,
      pagination: response.pagination,
      message: 'Estudiantes',
      title: 'Consultado',
    };
  }

  @ApiOperation({ summary: 'Save grades by teacher' })
  @Patch(':enrollmentDetailId')
  @Roles(RoleEnum.teacher)
  async saveGradesByTeacher(
    @Param('enrollmentDetailId', ParseUUIDPipe) enrollmentDetailId: string,
    @Body() dto: SaveGradesDto,
  ): Promise<ResponseHttpInterface> {
    const response = await this.service.saveGradesByTeacher(enrollmentDetailId, dto);

    return {
      data: response,
      message: 'Las calificaciones se guardaron correctamente',
      title: 'Actualizado',
    };
  }
}