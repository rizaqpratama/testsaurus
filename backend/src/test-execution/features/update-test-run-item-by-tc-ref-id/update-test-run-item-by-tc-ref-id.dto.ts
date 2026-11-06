import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { UpdateTestRunItemDto } from '../../domain/update-test-run-item.dto';

export class UpdateTestRunItemByTcRefIdDto extends UpdateTestRunItemDto {
  @ApiProperty({
    description: 'Selected Scenario Outline row reference. An optional leading @ is accepted.',
    example: '@LOGIN-42#3',
  })
  @IsString()
  @Matches(/^@?[^#\s]+#\d+$/, {
    message: 'tcRefId must use REF#IDX with a non-negative integer index',
  })
  tcRefId: string;
}
