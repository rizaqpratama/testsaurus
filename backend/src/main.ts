import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as yaml from 'js-yaml';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './platform/http/http-exception.filter';
import { TransformInterceptor } from './platform/http/transform.interceptor';
import { securityHeaders, swaggerUiSecurityHeaders } from './platform/http/security-headers';
import { Scope } from './identity/public/scopes';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Issue #92: every response carries the security headers. Registered before
  // the routes so nothing can answer without them; /api/docs then layers its own
  // policy on top, because Swagger UI cannot boot under the API one.
  app.use(securityHeaders());
  app.use('/api/docs', swaggerUiSecurityHeaders());

  app.useBodyParser('json', { limit: '100mb' });
  app.useBodyParser('urlencoded', { limit: '100mb', extended: true });

  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'uploads/*key', method: RequestMethod.GET },
      { path: 'health', method: RequestMethod.GET },
      { path: 'api/yaml', method: RequestMethod.GET },
    ],
  });

  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
    exposedHeaders: ['Content-Disposition', 'Content-Length', 'Content-Type'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  const config = new DocumentBuilder()
    .setTitle('Testsaurus API')
    .setDescription('The Testsaurus API description for test case management')
    .setVersion('1.0')
    .addBearerAuth()
    .addOAuth2({
      type: 'oauth2',
      flows: {
        authorizationCode: {
          authorizationUrl: process.env.OAUTH_AUTHORIZATION_URL ?? 'https://example.com/oauth/authorize',
          tokenUrl: process.env.OAUTH_TOKEN_URL ?? 'https://example.com/oauth/token',
          scopes: {
            [Scope.AI_CHAT]: 'Access AI chat endpoints',
            [Scope.READ_TEST_CASES]: 'Read test cases and related context',
            [Scope.READ_PRODUCT_KNOWLEDGE]: 'Read product knowledge documents',
          },
        },
      },
    })
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'api-key')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const yamlSpec = yaml.dump(document, { noRefs: true, lineWidth: -1 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app.getHttpAdapter().get('/api/yaml', (_req: any, res: any) => {
    res.setHeader('Content-Type', 'text/yaml');
    res.send(yamlSpec);
  });

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`Testsaurus backend running on http://localhost:${port}/api/v1`);
}
bootstrap();
