import { Injectable } from '@nestjs/common';
import { IdentityPrincipal } from '../../../identity/public/identity.types';
import { TestCaseSearch } from '../../domain/test-case-search';
import { TestCaseQueryDto } from './test-case-query.dto';

@Injectable()
export class SearchTestCasesUseCase {
  constructor(private readonly search: TestCaseSearch) {}
  execute(input: { query: TestCaseQueryDto; user: IdentityPrincipal | null }) {
    return this.search.search(input.query, input.user);
  }
}
