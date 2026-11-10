import { Injectable } from '@nestjs/common';
import { ProjectCoverageCapture } from '../../domain/project-coverage-capture';

@Injectable()
export class CaptureProjectCoverageUseCase {
  constructor(private readonly capture: ProjectCoverageCapture) {}

  execute(input: { projectId: number; now?: Date }): Promise<'created' | 'existing'> { return this.capture.capture(input.projectId, input.now); }
}
