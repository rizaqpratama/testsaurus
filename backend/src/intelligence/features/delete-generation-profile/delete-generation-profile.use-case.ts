import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GenerationProfile } from '../../domain/generation-profile.entity';
import { GenerationProfiles } from '../../domain/generation-profiles';

@Injectable()
export class DeleteGenerationProfileUseCase {
  constructor(
    @InjectRepository(GenerationProfile)
    private readonly repo: Repository<GenerationProfile>,
    private readonly profiles: GenerationProfiles,
  ) {}

  async execute(input: { id: number }): Promise<void> {
    const { id } = input;
    const profile = await this.profiles.findOne(id);
    await this.repo.remove(profile);
  }
}
