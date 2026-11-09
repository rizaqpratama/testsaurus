import { Injectable } from '@nestjs/common';

/** The timeline and categories views are deferred; the endpoint reports that explicitly. */
@Injectable()
export class GetTestRunReportCategoriesUseCase {
  execute(_input: { build?: string }) {
    return { data: { deferred: true }, meta: {} };
  }
}
