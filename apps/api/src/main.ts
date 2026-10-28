import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { applyAppConfig, buildSwaggerDocument } from './app.setup';
import { DEFAULT_API_PORT } from './config/config.constants';

/** 应用启动：安全头、代理/CORS、全局前缀、非生产 Swagger 与端口监听 */
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.set('trust proxy', config.get<number>('app.trustProxy') ?? 0);
  app.use(helmet());

  applyAppConfig(app);

  const corsOrigins = config.get<string[]>('app.corsOrigins') ?? [];
  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins });
  }

  if (config.get<string>('app.nodeEnv') !== 'production') {
    buildSwaggerDocument(app);
  }

  app.enableShutdownHooks();
  await app.listen(config.get<number>('app.port') ?? DEFAULT_API_PORT);
}
void bootstrap();
