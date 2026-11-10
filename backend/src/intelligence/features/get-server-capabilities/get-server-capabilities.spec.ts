import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../../../platform/public/public-route';
import { GetServerCapabilitiesController } from './get-server-capabilities.controller';
import { GetServerCapabilitiesUseCase } from './get-server-capabilities.use-case';

describe('GetServerCapabilitiesUseCase', () => {
  const semanticSearch = { isEnabled: true };
  const useCase = new GetServerCapabilitiesUseCase(semanticSearch as never);

  beforeEach(() => { semanticSearch.isEnabled = true; });

  it('reports semantic search as available', () => {
    expect(useCase.execute()).toEqual({ semanticSearch: true });
  });

  it('reports semantic search as unavailable when embeddings are off', () => {
    semanticSearch.isEnabled = false;
    expect(useCase.execute()).toEqual({ semanticSearch: false });
  });
});

describe('GetServerCapabilitiesController', () => {
  const handler = GetServerCapabilitiesController.prototype.capabilities;

  it('serves GET capabilities and delegates to the use case', () => {
    const operation = { execute: vi.fn().mockReturnValue({ semanticSearch: true }) };
    expect(new GetServerCapabilitiesController(operation as never).capabilities()).toEqual({ semanticSearch: true });
    expect(operation.execute).toHaveBeenCalledTimes(1);
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('capabilities');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
  });

  it('keeps the route behind authentication', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, GetServerCapabilitiesController)).toBeUndefined();
  });
});
