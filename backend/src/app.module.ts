import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { ProjectsModule } from './projects/projects.module';
import { FoldersModule } from './folders/folders.module';
import { TestCasesModule } from './test-cases/test-cases.module';
import { TagsModule } from './tags/tags.module';
import { TestRunsModule } from './test-runs/test-runs.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    ProjectsModule,
    FoldersModule,
    TestCasesModule,
    TagsModule,
    TestRunsModule,
  ],
})
export class AppModule {}
