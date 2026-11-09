import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { SemanticSearchService } from './intelligence/domain/embedding/semantic-search.service';

describe('AppController', () => {
  let controller: AppController;
  const semanticSearch = { isEnabled: true };

  beforeEach(async () => {
    semanticSearch.isEnabled = true;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: SemanticSearchService, useValue: semanticSearch }],
    }).compile();

    controller = module.get(AppController);
  });

  it('reports healthy', () => {
    expect(controller.health()).toEqual({ status: 'ok' });
  });

  it('reports semantic search as available', () => {
    expect(controller.capabilities()).toEqual({ semanticSearch: true });
  });

  it('reports semantic search as unavailable when embeddings are off', () => {
    semanticSearch.isEnabled = false;
    expect(controller.capabilities()).toEqual({ semanticSearch: false });
  });
});
