import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Delete, Param, ParseIntPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteTagUseCase } from './delete-tag.use-case';

@ApiTags('Tags')
@Controller()
export class DeleteTagController {
  constructor(private readonly operation: DeleteTagUseCase) {}

  @Delete('tags/:id')
  @ApiOperation({ operationId: 'TagsController_remove', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TAGS, 'Tag')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
