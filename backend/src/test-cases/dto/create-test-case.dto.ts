import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsIn,
  IsArray,
  IsInt,
  IsBoolean,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { TEST_CASE_AUTOMATION_COVERAGES } from '@testsaurus/shared';

class MetadataItemDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  @IsString()
  value: string;
}

export class CreateTestCaseDto {
  /**
   * @example "User logs in with valid credentials"
   */
  @IsString()
  @IsNotEmpty()
  title: string;

  /**
   * @example "Feature: Login\n  Scenario: user can log in\n    Given I am on the login page\n    When I enter valid credentials\n    Then I should be redirected to the dashboard"
   */
  @IsOptional()
  @IsString()
  content?: string;

  /**
   * @example "Covers the happy-path login flow for registered users"
   */
  @IsOptional()
  @IsString()
  description?: string;

  /**
   * @example "active"
   */
  @IsOptional()
  @IsIn(['draft', 'active', 'deprecated'])
  status?: string;

  /**
   * @example "high"
   */
  @IsOptional()
  @IsIn(['low', 'medium', 'high', 'critical'])
  priority?: string;

  /**
   * @example "manual"
   */
  @IsOptional()
  @IsIn(TEST_CASE_AUTOMATION_COVERAGES)
  automationTestCoverage?: string;

  /**
   * @example [{"key": "JiraTicket", "value": "TS-123"}]
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MetadataItemDto)
  metadata?: MetadataItemDto[];

  /**
   * @example [1, 2, 3]
   */
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  tagIds?: number[];

  /**
   * @example false
   */
  @IsOptional()
  @IsBoolean()
  isEmbedded?: boolean;
}
