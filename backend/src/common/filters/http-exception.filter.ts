import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';

    const normalizedMessage =
      typeof message === 'object'
        ? (message as any).message || message
        : message;

    if (!(exception instanceof HttpException) || status >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(
        `${request.method} ${request.url} failed with status ${status}: ${String(normalizedMessage)}`,
        stack,
      );
    }

    response.status(status).json({
      error: {
        statusCode: status,
        message: normalizedMessage,
        path: request.url,
        timestamp: new Date().toISOString(),
      },
    });
  }
}
