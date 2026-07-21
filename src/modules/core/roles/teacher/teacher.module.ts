import { Global, Module } from '@nestjs/common';
import { CatalogueModule } from '@modules/common/catalogue/catalogue.module';
import { coreProviders } from '@modules/core/core.provider';
import { SharedCoreModule } from '@modules/core/shared-core/shared-core.module';
import { controllers } from '@modules/core/roles/teacher/controllers';
import { GradesService } from '@modules/core/roles/teacher/services';

@Global()
@Module({
  imports: [CatalogueModule, SharedCoreModule],
  controllers,
  providers: [...coreProviders, GradesService],
  exports: [],
})
export class TeacherModule {}