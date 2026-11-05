import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Patch, Body, Param, ParseIntPipe } from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateTagUseCase } from './update-tag.use-case';
import { UpdateTagDto } from './update-tag.dto';

@ApiTags('Tags')
@Controller()
export class UpdateTagController {
  constructor(private readonly operation: UpdateTagUseCase) {}

  @Patch('tags/:id')
  @ApiOperation({ operationId: 'TagsController_update', summary: undefined })
  @RequireScope(Scope.WRITE_TAGS, 'Tag')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTagDto,
  ) {
    return this.operation.execute({ id, dto });
  }
}
