import { IsBoolean, IsOptional, IsString } from 'class-validator';
import type { UpsertTestRunNotificationConfigPayload } from '@testsaurus/shared';

export class UpsertTestRunNotificationConfigDto implements UpsertTestRunNotificationConfigPayload {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsString()
  webhookUrl?: string;
}
