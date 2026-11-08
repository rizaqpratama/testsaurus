import { Injectable } from '@nestjs/common';
import { GenerationProfile } from '../../domain/generation-profile.entity';
import { GenerationProfiles } from '../../domain/generation-profiles';

@Injectable()
export class ListGenerationProfilesUseCase {
  constructor(private readonly profiles: GenerationProfiles) {}

  execute(input: { projectId: number }): Promise<GenerationProfile[]> {
    const { projectId } = input;
    return this.profiles.findByProject(projectId);
  }
}
