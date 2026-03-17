import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from './project.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private readonly repo: Repository<Project>,
  ) {}

  async findAll(): Promise<Project[]> {
    return this.repo.find({ order: { createdAt: 'ASC' } });
  }

  async findOne(id: number): Promise<Project> {
    const project = await this.repo.findOne({ where: { id } });
    if (!project) throw new NotFoundException(`Project #${id} not found`);
    return project;
  }

  async create(dto: CreateProjectDto): Promise<Project> {
    const slug = dto.slug || this.slugify(dto.name);
    const existing = await this.repo.findOne({ where: [{ name: dto.name }, { slug }] });
    if (existing) throw new ConflictException('Project name or slug already exists');
    const project = this.repo.create({ ...dto, slug });
    return this.repo.save(project);
  }

  async update(id: number, dto: UpdateProjectDto): Promise<Project> {
    const project = await this.findOne(id);
    const d = dto as any;
    if (d.name && d.name !== project.name) {
      const existing = await this.repo.findOne({ where: { name: d.name } });
      if (existing) throw new ConflictException('Project name already exists');
    }
    if (d.slug) {
      project.slug = d.slug;
    } else if (d.name) {
      project.slug = this.slugify(d.name);
    }
    Object.assign(project, dto);
    return this.repo.save(project);
  }

  async remove(id: number): Promise<void> {
    const project = await this.findOne(id);
    await this.repo.remove(project);
  }

  private slugify(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
  }
}
