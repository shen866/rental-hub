import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { applyAppConfig, buildSwaggerDocument } from './app.setup';
import { DEFAULT_API_PORT } from './config/config.constants';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.use(helmet());

  applyAppConfig(app);

  const corsOrigins = config.get<string[]>('app.corsOrigins') ?? [];
  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins });
  }

  buildSwaggerDocument(app);

  await app.listen(config.get<number>('app.port') ?? DEFAULT_API_PORT);
}
void bootstrap();
