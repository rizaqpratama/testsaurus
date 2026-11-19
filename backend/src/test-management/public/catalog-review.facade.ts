import { Injectable } from '@nestjs/common';
import { TestCaseFilter } from '@testsaurus/shared';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { CountFilteredCatalogCasesUseCase } from '../features/count-filtered-catalog-cases/count-filtered-catalog-cases.use-case';
import { GetCatalogHealthSourcesUseCase } from '../features/get-catalog-health-sources/get-catalog-health-sources.use-case';
import { GetCatalogReviewCandidatesUseCase } from '../features/get-catalog-review-candidates/get-catalog-review-candidates.use-case';
import { ListProjectCatalogCaseIdsUseCase } from '../features/list-project-catalog-case-ids/list-project-catalog-case-ids.use-case';
import { LockCatalogProjectUseCase } from '../features/lock-catalog-project/lock-catalog-project.use-case';
import { LockCatalogReviewCaseUseCase } from '../features/lock-catalog-review-case/lock-catalog-review-case.use-case';
import { PromoteReviewedCatalogCaseUseCase } from '../features/promote-reviewed-catalog-case/promote-reviewed-catalog-case.use-case';
import { CatalogHealthSource, CatalogReviewCandidate, CatalogReviewFilter } from './catalog-review.types';
@Injectable()
export class CatalogReviewFacade {
  constructor(private readonly projects: LockCatalogProjectUseCase,
    private readonly counts: CountFilteredCatalogCasesUseCase,
    private readonly sources: GetCatalogHealthSourcesUseCase,
    private readonly ids: ListProjectCatalogCaseIdsUseCase,
    private readonly candidates: GetCatalogReviewCandidatesUseCase,
    private readonly locks: LockCatalogReviewCaseUseCase,
    private readonly promotions: PromoteReviewedCatalogCaseUseCase) { }
  lockProject(projectId: number, scope: DatabaseTransactionScope): Promise<boolean> { return this.projects.execute({ projectId, scope }); }
  countFiltered(projectId: number, filter: TestCaseFilter, scope: DatabaseTransactionScope): Promise<number> { return this.counts.execute({ projectId, filter, scope }); }
  healthSources(projectId: number, scope: DatabaseTransactionScope): Promise<CatalogHealthSource[]> { return this.sources.execute({ projectId, scope }); }
  projectCaseIds(projectId: number, scope: DatabaseTransactionScope): Promise<number[]> { return this.ids.execute({ projectId, scope }); }
  reviewCandidates(projectId: number, filter: CatalogReviewFilter, scope: DatabaseTransactionScope): Promise<CatalogReviewCandidate[]> { return this.candidates.execute({ projectId, filter, scope }); }
  lockReviewCase(projectId: number, id: number, scope: DatabaseTransactionScope): Promise<CatalogReviewCandidate | null> { return this.locks.execute({ projectId, id, scope }); }
  promoteReviewedCase(projectId: number, id: number, scope: DatabaseTransactionScope): Promise<void> { return this.promotions.execute({ projectId, id, scope }); }
}
