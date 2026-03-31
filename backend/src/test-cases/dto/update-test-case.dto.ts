import { PartialType } from '@nestjs/swagger';
import { IsInt, IsOptional } from 'class-validator';
import { CreateTestCaseDto } from './create-test-case.dto';

export class UpdateTestCaseDto extends PartialType(CreateTestCaseDto) {
  @IsOptional()
  @IsInt()
  folderId?: number;
}
