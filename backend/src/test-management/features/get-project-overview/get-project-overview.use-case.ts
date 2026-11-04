import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ProjectStats } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { eligibleCoverageQuery, summarizeCoverage } from '../../../coverage-reporting/coverage-summary';
import { Folder } from '../../../folders/folder.entity';
import { Project } from '../../../projects/project.entity';
import { Tag } from '../../../tags/tag.entity';
import { TestCase } from '../../../test-cases/test-case.entity';
import { requireProject } from '../../domain/project-rules';
import { ProjectExecutionOverviewRegistry } from '../../public/project-execution-overview.registry';


@Injectable()
export class GetProjectOverviewUseCase {
  constructor(
    private readonly executionOverview: ProjectExecutionOverviewRegistry,
    @InjectRepository(Project) private readonly repo: Repository<Project>,
    @InjectRepository(TestCase) private readonly tcRepo: Repository<TestCase>,
    @InjectRepository(Tag) private readonly tagRepo: Repository<Tag>,
    @InjectRepository(Folder) private readonly folderRepo: Repository<Folder>
  ) {}

  async execute(input: { projectId: number }): Promise<ProjectStats> {
    const { projectId } = input;
    // Read on each page load so case edits, scheduled reclassification, and run
    // ingestion cannot leave a stale overview behind a separate stats cache.
    await requireProject(this.repo, projectId);

    const [
      tcByStatusRaw,
      tcByPriorityRaw,
      recentTcs,
      executionOverview,
      coverageByAutomationRaw,
      tagsRaw,
      folderBreakdownRaw,
    ] = await Promise.all([
      this.tcRepo
        .createQueryBuilder('tc')
        .select('tc.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('tc.projectId = :projectId', { projectId })
        .groupBy('tc.status')
        .getRawMany(),

      this.tcRepo
        .createQueryBuilder('tc')
        .select('tc.priority', 'priority')
        .addSelect('COUNT(*)', 'count')
        .where('tc.projectId = :projectId', { projectId })
        .groupBy('tc.priority')
        .getRawMany(),

      this.tcRepo.find({
        where: { projectId },
        order: { createdAt: 'DESC' },
        take: 5,
        select: ['id', 'refId', 'title', 'status', 'priority', 'createdAt'],
      }),

      this.executionOverview.read(projectId),

      eligibleCoverageQuery(this.tcRepo, projectId).getRawMany(),

      this.tagRepo
        .createQueryBuilder('tag')
        .leftJoin('test_case_tags', 'tct', 'tct."tagId" = tag.id')
        .select('tag.id', 'id')
        .addSelect('tag.name', 'name')
        .addSelect('tag.color', 'color')
        .addSelect('COUNT(tct."testCaseId")', 'count')
        .where('tag.projectId = :projectId', { projectId })
        .groupBy('tag.id')
        .orderBy('count', 'DESC')
        .limit(8)
        .getRawMany(),

      this.folderRepo
        .createQueryBuilder('f')
        .leftJoin('test_cases', 'tc', 'tc.folderId = f.id')
        .select('f.id', 'id')
        .addSelect('f.name', 'name')
        .addSelect('COUNT(tc.id)', 'testCaseCount')
        .where('f.projectId = :projectId', { projectId })
        .andWhere('f.parentId IS NULL')
        .groupBy('f.id')
        .orderBy('f.position', 'ASC')
        .getRawMany(),

    ]);

    const tcByStatus = { draft: 0, active: 0, deprecated: 0 };
    tcByStatusRaw.forEach((r) => { tcByStatus[r.status] = Number(r.count); });
    const tcTotal = tcByStatus.draft + tcByStatus.active + tcByStatus.deprecated;

    const tcByPriority = { low: 0, medium: 0, high: 0, critical: 0 };
    tcByPriorityRaw.forEach((r) => { tcByPriority[r.priority] = Number(r.count); });

    const coverageSummary = summarizeCoverage(coverageByAutomationRaw);
    const categories = coverageSummary.categoryCounts;

    const result: ProjectStats = {
      calculatedAt: new Date().toISOString(),
      testCases: {
        total: tcTotal,
        byStatus: tcByStatus,
        byPriority: tcByPriority,
        recentlyAdded: recentTcs,
      },
      testRuns: executionOverview.testRuns,
      coverage: {
        eligibleCount: coverageSummary.eligibleCount,
        autoCount: categories.auto,
        manualCount: categories.manual,
        modifiedCount: categories.modified,
        staleCount: categories.stale,
        skippedCount: categories.skipped,
        otherCount: categories.other,
        unknownCount: categories.unknown,
        coveragePercent: coverageSummary.coveragePercent === null ? null : Number(coverageSummary.coveragePercent),
      },
      tags: tagsRaw.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        count: Number(t.count),
      })),
      folderBreakdown: folderBreakdownRaw.map((f) => ({
        id: f.id,
        name: f.name,
        testCaseCount: Number(f.testCaseCount),
      })),
      teamWorkload: executionOverview.teamWorkload,
    };

    return result;
  }
}
