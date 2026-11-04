import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityFacade } from '../../identity/public/identity.facade';
import { Project } from '../../projects/project.entity';
import { GithubDiscoveryAccess } from './github-catalog-source';
@Injectable()
export class GithubDiscoveryAccessResolver {
 constructor(private readonly identity: IdentityFacade, @InjectRepository(Project) private readonly projectRepo: Repository<Project>) {}
 async resolve(projectId: number, userId: number): Promise<GithubDiscoveryAccess> {
      const token = await this.identity.resolveGithubToken(userId);
    if (!token) {
      throw new BadRequestException('GitHub PAT not configured. Add it in Settings → Integrations.');
    }
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    const owner = project?.githubRepoOwner?.trim();
    if (!owner) {
      throw new BadRequestException('GitHub owner is not configured for this project.');
    }
    return { projectId, owner, token };
  
 }
}
