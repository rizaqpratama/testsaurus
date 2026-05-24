import { IsInt, IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';
import { WorkflowEntrypoint, WorkflowType } from '../types/workflow.types';

export class RunWorkflowDto {
  @IsString()
  @IsNotEmpty()
  workflowType: WorkflowType;

  @IsString()
  @IsNotEmpty()
  entrypoint: WorkflowEntrypoint;

  @IsObject()
  input: Record<string, unknown>;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsInt()
  projectId: number;

  @IsOptional()
  @IsInt()
  sessionId?: number;
}
