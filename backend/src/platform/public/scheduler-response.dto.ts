import { ApiProperty } from '@nestjs/swagger';

/** Plain HTTP schemas retained from the scheduler API; these are not entities. */
export class Schedule {
  @ApiProperty({"format": "date-time", "type": "string"})
  createdAt: Date;
  @ApiProperty({"type": "string"})
  cronExpression: string;
  @ApiProperty({"type": "number"})
  executionCount: number;
  @ApiProperty({"type": "string"})
  id: string;
  @ApiProperty({"type": "boolean"})
  isEnabled: boolean;
  @ApiProperty({"type": "string"})
  jobType: string;
  @ApiProperty({"format": "date-time", "nullable": true, "type": "string"})
  lastErrorAt: Date | null;
  @ApiProperty({"nullable": true, "type": "string"})
  lastErrorMessage: string | null;
  @ApiProperty({"format": "date-time", "nullable": true, "type": "string"})
  lastRunAt: Date | null;
  @ApiProperty({"type": "string"})
  name: string;
  @ApiProperty({"format": "date-time", "nullable": true, "type": "string"})
  nextRunAt: Date | null;
  @ApiProperty({"additionalProperties": true, "nullable": true, "type": "object"})
  payload: Record<string, unknown> | null;
  @ApiProperty({"nullable": true, "type": "number"})
  projectId: number | null;
  @ApiProperty({"type": "string"})
  timezone: string;
  @ApiProperty({"format": "date-time", "type": "string"})
  updatedAt: Date;
}

export class ScheduleExecution {
  @ApiProperty({"format": "date-time", "type": "string"})
  createdAt: Date;
  @ApiProperty({"nullable": true, "type": "string"})
  error: string | null;
  @ApiProperty({"format": "date-time", "nullable": true, "type": "string"})
  finishedAt: Date | null;
  @ApiProperty({"type": "string"})
  id: string;
  @ApiProperty({"additionalProperties": true, "nullable": true, "type": "object"})
  result: Record<string, unknown> | null;
  @ApiProperty({ type: () => Schedule })
  schedule: Schedule;
  @ApiProperty({"type": "string"})
  scheduleId: string;
  @ApiProperty({"format": "date-time", "type": "string"})
  startedAt: Date;
  @ApiProperty({"enum": ["completed", "failed", "running"], "type": "string"})
  status: 'completed' | 'failed' | 'running';
  @ApiProperty({"format": "date-time", "type": "string"})
  updatedAt: Date;
}

