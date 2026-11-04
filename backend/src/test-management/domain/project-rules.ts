import { Cache } from '@nestjs/cache-manager';
import { NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Project } from '../../projects/project.entity';

export async function requireProject(repo: Repository<Project>, id: number): Promise<Project> {
  const project = await repo.findOne({ where: { id } });
  if (!project) throw new NotFoundException(`Project #${id} not found`);
  return project;
}

export async function bumpProjectsGeneration(cache: Cache): Promise<void> {
  await cache.set('projects:gen', Date.now(), 3_600_000);
}

export function slugify(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
  }
