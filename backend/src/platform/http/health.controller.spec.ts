import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../public/public-route';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const handler = HealthController.prototype.health;

  it('reports healthy', () => {
    expect(new HealthController().health()).toEqual({ status: 'ok' });
  });

  it('stays an unauthenticated GET /health at the controller root', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('health');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(PATH_METADATA, HealthController)).toBe('/');
  });
});
