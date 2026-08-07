import { IsString, IsNotEmpty } from 'class-validator';

export class DuplicateTestCaseDto {
  /**
   * Title for the copy. Everything else is taken from the source test case.
   * @example "User logs in with valid credentials (1)"
   */
  @IsString()
  @IsNotEmpty()
  title: string;
}
