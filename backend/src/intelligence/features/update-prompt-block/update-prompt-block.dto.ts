import { IsString } from 'class-validator';

export class UpdatePromptBlockDto {
  @IsString()
  content: string;
}
