import { JsonApiResponse } from './cucumber-source.types';

export const CUCUMBER_SOURCE: unique symbol = Symbol('CucumberSource');
export interface CucumberSource {
  isEnabled(userId?: number): Promise<boolean>;
  fetch(path: string, userId?: number): Promise<JsonApiResponse>;
}
