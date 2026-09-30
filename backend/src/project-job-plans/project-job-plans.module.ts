import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectJobPlan } from './project-job-plan.entity';
import { ProjectJobPlansController } from './project-job-plans.controller';
import { ProjectJobPlansService } from './project-job-plans.service';

@Module({
  imports: [TypeOrmModule.forFeature([ProjectJobPlan])],
  controllers: [ProjectJobPlansController],
  providers: [ProjectJobPlansService],
  exports: [ProjectJobPlansService],
})
export class ProjectJobPlansModule {}
