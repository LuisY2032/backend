import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Brackets, DataSource, EntityManager, Repository } from 'typeorm';
import { ConfigEnum } from '@utils/enums';
import { CatalogueEnrollmentsAcademicStateEnum } from '@modules/core/shared-core/enums';
import { SaveGradesDto, FilterStudentGradeDto } from '@modules/core/roles/teacher/dto/grade';
import {
  CatalogueEntity,
  EnrollmentDetailEntity,
  GradeEntity,
  PartialEntity,
  TeacherDistributionEntity,
} from '@modules/core/entities';
import { CoreRepositoryEnum } from '@modules/core/shared-core/enums';
import { QueryBuilderHelper } from '@modules/core/shared-core/helpers';

// ⚠️ Pendiente: aún no existe sembrado en la BD. Mientras tanto, se maneja con try/catch abajo.
const ACADEMIC_STATE_CATALOGUE_TYPE = 'enrollments_academic_state';

const MINIMUM_PASSING_GRADE = 3.5; // sobre 5
const MINIMUM_ATTENDANCE = 70; // porcentaje

@Injectable()
export class GradesService {
  constructor(
    @Inject(ConfigEnum.PG_DATA_SOURCE) private readonly dataSource: DataSource,
    @Inject(CoreRepositoryEnum.enrollmentDetailRepository)
    private readonly enrollmentDetailRepository: Repository<EnrollmentDetailEntity>,
    @Inject(CoreRepositoryEnum.teacherDistributionRepository)
    private readonly teacherDistributionRepository: Repository<TeacherDistributionEntity>,
  ) {}

  async saveGradesByTeacher(
    enrollmentDetailId: string,
    dto: SaveGradesDto,
  ): Promise<EnrollmentDetailEntity> {
    return this.dataSource.transaction(async (manager) => {
      const enrollmentDetail = await manager.findOne(EnrollmentDetailEntity, {
        where: { id: enrollmentDetailId },
        relations: { grades: { partial: true } },
      });

      if (!enrollmentDetail) {
        throw new NotFoundException('El detalle de matrícula no se encontró');
      }

      const teacherDistribution = await manager.findOne(TeacherDistributionEntity, {
        where: { id: dto.teacherDistributionId },
        relations: { partialPermissions: { partial: true } },
      });

      if (!teacherDistribution) {
        throw new NotFoundException('La distribución del docente no se encontró');
      }

      if (
        enrollmentDetail.subjectId !== teacherDistribution.subjectId ||
        enrollmentDetail.workdayId !== teacherDistribution.workdayId ||
        enrollmentDetail.parallelId !== teacherDistribution.parallelId
      ) {
        throw new ConflictException('El estudiante no pertenece a esta distribución de docente');
      }

      const partials = await manager.find(PartialEntity);
      const partial1 = partials.find((p) => p.code === '1');
      const partial2 = partials.find((p) => p.code === '2');

      if (!partial1) {
  throw new NotFoundException('No se encontró el parcial 1');
}

if (!partial2) {
  throw new NotFoundException('No se encontró el parcial 2');
}

      const isPartialEnabled = (partialId: string) =>
        teacherDistribution.partialPermissions.some(
          (permission) => permission.partialId === partialId && permission.enabled,
        );

      if (dto.grade1 !== undefined && dto.grade1 !== null) {
        if (!isPartialEnabled(partial1.id)) {
          throw new ConflictException('El parcial 1 no está habilitado para calificar');
        }
        await this.upsertGrade(manager, enrollmentDetail.id, partial1.id, dto.grade1);
      }

      if (dto.grade2 !== undefined && dto.grade2 !== null) {
        if (!isPartialEnabled(partial2.id)) {
          throw new ConflictException('El parcial 2 no está habilitado para calificar');
        }
        await this.upsertGrade(manager, enrollmentDetail.id, partial2.id, dto.grade2);
      }

      if (dto.attendance !== undefined && dto.attendance !== null) {
        enrollmentDetail.finalAttendance = dto.attendance;
      }

      const grade1Value =
        dto.grade1 ?? enrollmentDetail.grades.find((g) => g.partial.code === '1')?.value ?? null;
      const grade2Value =
        dto.grade2 ?? enrollmentDetail.grades.find((g) => g.partial.code === '2')?.value ?? null;

      if (grade1Value !== null && grade2Value !== null) {
        const finalGrade = (Number(grade1Value) + Number(grade2Value)) / 2;
        enrollmentDetail.finalGrade = finalGrade;

        const isApproved =
          finalGrade >= MINIMUM_PASSING_GRADE &&
          (enrollmentDetail.finalAttendance ?? 0) >= MINIMUM_ATTENDANCE;

        try {
          const academicState = await this.getAcademicState(
            manager,
            isApproved
              ? CatalogueEnrollmentsAcademicStateEnum.APPROVED
              : CatalogueEnrollmentsAcademicStateEnum.REPROVED,
          );
          enrollmentDetail.academicStateId = academicState.id;
        } catch {
          // El catálogo de estado académico aún no está sembrado en la BD.
          // Se guarda finalGrade igual; academicStateId queda sin asignar por ahora.
        }
      }

      return manager.save(enrollmentDetail);
    });
  }

  async findStudentsByTeacherDistribution(
    teacherDistributionId: string,
    params: FilterStudentGradeDto,
  ) {
    const teacherDistribution = await this.teacherDistributionRepository.findOneBy({
      id: teacherDistributionId,
    });

    if (!teacherDistribution) {
      throw new NotFoundException('La distribución del docente no se encontró');
    }

    const query = this.enrollmentDetailRepository
      .createQueryBuilder('enrollmentDetail')
      .innerJoin('enrollmentDetail.enrollment', 'enrollment')
      .innerJoin('enrollment.student', 'student')
      .innerJoin('student.user', 'user')
      .leftJoinAndSelect('enrollmentDetail.grades', 'grades')
      .leftJoinAndSelect('grades.partial', 'partial')
      .addSelect([
        'enrollment.id',
        'student.id',
        'user.identification',
        'user.name',
        'user.lastname',
      ])
      .where('enrollmentDetail.subjectId = :subjectId', {
        subjectId: teacherDistribution.subjectId,
      })
      .andWhere('enrollmentDetail.workdayId = :workdayId', {
        workdayId: teacherDistribution.workdayId,
      })
      .andWhere('enrollmentDetail.parallelId = :parallelId', {
        parallelId: teacherDistribution.parallelId,
      })
      .andWhere('enrollment.schoolPeriodId = :schoolPeriodId', {
        schoolPeriodId: teacherDistribution.schoolPeriodId,
      });

    if (params.search) {
      query.andWhere(
        new Brackets((qb) => {
          qb.where('user.identification ILIKE :search', {
            search: `%${params.search}%`,
          }).orWhere("CONCAT(user.name, ' ', user.lastname) ILIKE :search", {
            search: `%${params.search}%`,
          });
        }),
      );
    }

    if (params.page && params.limit) {
      QueryBuilderHelper.applyPagination(query, params.page, params.limit);
    }

    const [data, total] = await query.getManyAndCount();

    const items = data.map((detail) => ({
      id: detail.id,
      identification: detail.enrollment.student.user.identification,
      fullName: `${detail.enrollment.student.user.name} ${detail.enrollment.student.user.lastname}`,
      grade1: detail.grades.find((g) => g.partial.code === '1')?.value ?? null,
      grade2: detail.grades.find((g) => g.partial.code === '2')?.value ?? null,
      attendance: detail.finalAttendance,
    }));

    return { data: items, pagination: { totalItems: total, limit: params.limit } };
  }

  private async getAcademicState(
    manager: EntityManager,
    code: CatalogueEnrollmentsAcademicStateEnum,
  ): Promise<CatalogueEntity> {
    const catalogue = await manager.findOne(CatalogueEntity, {
      where: { type: ACADEMIC_STATE_CATALOGUE_TYPE, code },
    });

    if (!catalogue) {
      throw new NotFoundException(`No se encontró el catálogo de estado académico: ${code}`);
    }

    return catalogue;
  }

  private async upsertGrade(
    manager: EntityManager,
    enrollmentDetailId: string,
    partialId: string,
    value: number,
  ): Promise<GradeEntity> {
    let grade = await manager.findOne(GradeEntity, { where: { enrollmentDetailId, partialId } });

    if (grade) {
      grade.value = value;
    } else {
      grade = manager.create(GradeEntity, { enrollmentDetailId, partialId, value });
    }

    return manager.save(grade);
  }
}