import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { applyAppConfig, buildSwaggerDocument } from './app.setup';
import { DEFAULT_API_PORT } from './config/config.constants';

/** 应用启动：安全头、代理/CORS、全局前缀、非生产 Swagger 与端口监听 */
async function bootstrap() {
  const development = (process.env.NODE_ENV ?? 'development') === 'development';
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    development ? { logger: ['warn', 'error', 'fatal'] } : {},
  );
  const config = app.get(ConfigService);

  app.set('trust proxy', config.get<number>('app.trustProxy') ?? 0);
  app.use(helmet());

  applyAppConfig(app);

  const corsOrigins = config.get<string[]>('app.corsOrigins') ?? [];
  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins, exposedHeaders: ['X-Request-Id'] });
  }

  if (config.get<string>('app.nodeEnv') !== 'production') {
    SwaggerModule.setup('api/api-docs', app, () => buildSwaggerDocument(app), {
      jsonDocumentUrl: 'api/api-docs-json',
    });
  }

  app.enableShutdownHooks();
  const port = config.get<number>('app.port') ?? DEFAULT_API_PORT;
  await app.listen(port);
  if (development) console.info(`API 已就绪 http://localhost:${port}`);
}
void bootstrap();
