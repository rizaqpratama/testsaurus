import type { ExceptionFilter, NestInterceptor } from '@nestjs/common';
import type { RequestHandler } from 'express';
import { HttpExceptionFilter } from '../http/http-exception.filter';
import { securityHeaders, swaggerUiSecurityHeaders } from '../http/security-headers';
import { TransformInterceptor } from '../http/transform.interceptor';

/**
 * Global HTTP behavior for the application entry point. `main.ts` keeps the
 * `useGlobal*` registrations (ordering and DI semantics stay as they were) and
 * obtains the implementations here instead of reaching into `platform/http`.
 */
export function createResponseEnvelopeInterceptor(): NestInterceptor {
  return new TransformInterceptor();
}

export function createHttpExceptionFilter(): ExceptionFilter {
  return new HttpExceptionFilter();
}

export function createSecurityHeaders(): RequestHandler {
  return securityHeaders();
}

export function createSwaggerUiSecurityHeaders(): RequestHandler {
  return swaggerUiSecurityHeaders();
}
