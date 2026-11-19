import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Post, Body, Param, ParseIntPipe } from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateTagUseCase } from './create-tag.use-case';
import { CreateTagDto } from './create-tag.dto';

@ApiTags('Tags')
@Controller()
export class CreateTagController {
  constructor(private readonly operation: CreateTagUseCase) {}

  @Post('projects/:projectId/tags')
  @ApiOperation({ operationId: 'TagsController_create', summary: undefined })
  @RequireScope(Scope.WRITE_TAGS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTagDto,
  ) {
    return this.operation.execute({ projectId, dto });
  }
}
