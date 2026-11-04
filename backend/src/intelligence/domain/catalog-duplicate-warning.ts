import { Logger } from '@nestjs/common';
import { generateFingerprint, parseGherkin } from '../../embedding/gherkin-parser';
import { SemanticSearchService } from '../../embedding/semantic-search.service';

export function warnCatalogDuplicate(semantic: SemanticSearchService, logger: Logger, testCaseId: number, content: string, projectId: number): void {
  if (!semantic) return;
  const parsed = parseGherkin(content ?? '');
  const fingerprint = generateFingerprint(parsed.whenSteps, parsed.thenSteps);
  if (!fingerprint) return;
  semantic
    .checkDuplicate(fingerprint, projectId, testCaseId)
    .then((dupes) => {
      if (dupes.length > 0) {
        const refs = dupes.map((d) => `${d.refId} "${d.title}"`).join(', ');
        logger.warn(
          `TC-${testCaseId} fingerprint matches existing test case(s): ${refs}`,
        );
      }
    })
    .catch(() => undefined);
}
