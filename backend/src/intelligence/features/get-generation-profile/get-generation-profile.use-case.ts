import { Injectable } from '@nestjs/common';
import { GenerationProfile } from '../../domain/generation-profile.entity';
import { GenerationProfiles } from '../../domain/generation-profiles';

@Injectable()
export class GetGenerationProfileUseCase {
  constructor(private readonly profiles: GenerationProfiles) {}

  execute(input: { id: number }): Promise<GenerationProfile> {
    const { id } = input;
    return this.profiles.findOne(id);
  }
}
