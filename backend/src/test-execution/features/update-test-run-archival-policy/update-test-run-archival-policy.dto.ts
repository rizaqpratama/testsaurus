import { PartialType } from '@nestjs/mapped-types';
import { CreateTestRunArchivalPolicyDto } from '../../domain/create-test-run-archival-policy.dto';

export class UpdateTestRunArchivalPolicyDto extends PartialType(CreateTestRunArchivalPolicyDto) {}
