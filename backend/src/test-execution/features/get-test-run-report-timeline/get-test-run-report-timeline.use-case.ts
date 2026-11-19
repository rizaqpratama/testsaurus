import { Injectable } from '@nestjs/common';

/** The timeline and categories views are deferred; the endpoint reports that explicitly. */
@Injectable()
export class GetTestRunReportTimelineUseCase {
  execute(_input: { build?: string }) {
    return { data: { deferred: true }, meta: {} };
  }
}
