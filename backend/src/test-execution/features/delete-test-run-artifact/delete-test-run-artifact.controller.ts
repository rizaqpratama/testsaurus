import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteTestRunArtifactUseCase } from './delete-test-run-artifact.use-case';

@ApiTags('TestRuns')
@Controller()
export class DeleteTestRunArtifactController {
  constructor(private readonly operation: DeleteTestRunArtifactUseCase) {}

  @Delete('test-run-artifacts/:id')
  @ApiOperation({ operationId: 'TestRunsController_deleteArtifact', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunArtifact')
  deleteArtifact(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
