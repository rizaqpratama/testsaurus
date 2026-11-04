import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { getTestCaseGherkinValidationMessage } from '../../common/gherkin.utils';
import { Project } from '../../projects/project.entity';

export async function claimNextTestCaseRef(projectId: number, em: EntityManager): Promise<{ prefix: string; num: number } | null> {
    const project = await em.findOne(Project, {
      where: { id: projectId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!project?.tcPrefix) return null;
    project.nextRefNumber += 1;
    await em.save(Project, project);
    return { prefix: project.tcPrefix, num: project.nextRefNumber };
  }

export async function nextTestCaseSequence(projectId: number, folderId: number | null, runner: Pick<EntityManager, 'query'>): Promise<number> {
    const rows: { max: string | null }[] = await runner.query(
      `SELECT MAX("sequence") AS max FROM "test_cases"
       WHERE "projectId" = $1 AND "folderId" IS NOT DISTINCT FROM $2`,
      [projectId, folderId],
    );
    return Number(rows[0]?.max ?? 0) + 1;
  }

export function assertValidTestCaseContent(content: string): void {
    const message = getTestCaseGherkinValidationMessage(content);
    if (message) {
      throw new BadRequestException(message);
    }
  }
