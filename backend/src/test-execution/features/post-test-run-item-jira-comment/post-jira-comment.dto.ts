import { IsString, IsOptional, IsNotEmpty } from 'class-validator';

export class PostJiraCommentDto {
  @IsString()
  @IsNotEmpty()
  ticketId: string;

  @IsString()
  @IsOptional()
  commentBody?: string;
}
