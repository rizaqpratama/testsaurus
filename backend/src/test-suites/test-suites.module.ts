import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestSuite } from './test-suite.entity';
import { TestSuiteWorkflow } from './test-suite-workflow.entity';
import { TestSuiteBambooPlan } from './test-suite-bamboo-plan.entity';
import { TestSuitesController } from './test-suites.controller';
import { TestSuitesService } from './test-suites.service';

@Module({
  imports: [TypeOrmModule.forFeature([TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan])],
  controllers: [TestSuitesController],
  providers: [TestSuitesService],
  exports: [TestSuitesService],
})
export class TestSuitesModule {}
