import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { assertAllowedArtifactUpload, MAX_ARTIFACT_UPLOAD_BYTES } from '../../../test-runs/artifact-file-types';
import { UploadTestRunArtifactUseCase } from './upload-test-run-artifact.use-case';

@ApiTags('TestRuns')
@Controller()
export class UploadTestRunArtifactController {
  constructor(private readonly operation: UploadTestRunArtifactUseCase) {}

  @Post('test-run-items/:id/artifacts')
  @ApiOperation({ operationId: 'TestRunsController_uploadArtifact', summary: undefined })
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_ARTIFACT_UPLOAD_BYTES, files: 1 } }),
  )
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  uploadArtifact(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
    @Body('stepIndex') stepIndex?: string,
  ) {
    assertAllowedArtifactUpload(file);
    // The extension is validated above, so it is safe to carry into the key —
    // and the serve route reads the served content type back out of it.
    const key = `${uuidv4()}${extname(file.originalname).toLowerCase()}`;
    return this.operation.execute({ itemId: id, file, key, stepIndex: stepIndex != null ? Number(stepIndex) : null });
  }
}
