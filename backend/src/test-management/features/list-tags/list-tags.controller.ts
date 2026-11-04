import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTagsUseCase } from './list-tags.use-case';

@ApiTags('Tags')
@Controller()
export class ListTagsController {
  constructor(private readonly operation: ListTagsUseCase) {}

  @Get('projects/:projectId/tags')
  @ApiOperation({ operationId: 'TagsController_findByProject', summary: undefined })
  @RequireScope(Scope.READ_TAGS)
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
