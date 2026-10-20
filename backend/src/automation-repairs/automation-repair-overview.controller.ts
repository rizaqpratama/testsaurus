import {Controller,Get,Param,ParseIntPipe,Query,UseGuards} from '@nestjs/common';
import {Type} from 'class-transformer';
import {IsIn,IsInt,IsOptional,IsString,Max,Min} from 'class-validator';
import {AuthGuard} from '../common/guards/auth.guard';
import {ProjectScopeGuard} from '../common/guards/project-scope.guard';
import {RequireScope} from '../common/decorators/require-scope.decorator';
import {Scope} from '../common/scopes';
import {AutomationRepairOverviewService} from './automation-repair-overview.service';
export class InvestigationOverviewQuery {
  @IsOptional() @IsIn(['live','snapshot']) mode:'live'|'snapshot'='live';
  @IsOptional() @IsString() date?:string;
  @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(100_000) page=1;
}
@Controller('projects/:projectId/automation-repair-overview')
@UseGuards(AuthGuard,ProjectScopeGuard)
export class AutomationRepairOverviewController {
  constructor(private readonly overview:AutomationRepairOverviewService){}
  @Get()
  @RequireScope(Scope.READ_TEST_RUNS)
  get(@Param('projectId',ParseIntPipe)projectId:number,@Query()query:InvestigationOverviewQuery) {
    return this.overview.get(projectId,query.mode,query.date,query.page);
  }
}
