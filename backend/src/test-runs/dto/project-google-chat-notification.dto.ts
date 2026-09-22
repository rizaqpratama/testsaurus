import { IsArray, IsInt, IsOptional, IsString } from 'class-validator';
import type {
  ReplaceProjectGoogleChatNotificationTestRunsPayload,
  UpsertProjectGoogleChatNotificationPayload,
} from '@testsaurus/shared';

export class UpsertProjectGoogleChatNotificationDto implements UpsertProjectGoogleChatNotificationPayload {
  @IsOptional()
  @IsString()
  webhookUrl?: string;
}

export class ReplaceProjectGoogleChatNotificationTestRunsDto implements ReplaceProjectGoogleChatNotificationTestRunsPayload {
  @IsArray()
  @IsInt({ each: true })
  testRunIds!: number[];
}
