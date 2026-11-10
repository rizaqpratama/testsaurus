import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

// Deliberately not named *.dto.ts: the Swagger plugin only introspects DTO-suffixed files, and the
// legacy API published this request without properties. Renaming it would add a schema to OpenAPI.
export class UpdateBuildExclusionDto {
  @IsBoolean() excluded: boolean;
  @IsString() @MinLength(1) @MaxLength(1000) reason: string;
}
