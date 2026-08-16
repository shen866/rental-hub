import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { applyAppConfig, buildSwaggerDocument } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  applyAppConfig(app);

  const corsOrigins = config.get<string[]>('app.corsOrigins') ?? [];
  app.enableCors({ origin: corsOrigins.length > 0 ? corsOrigins : true });

  buildSwaggerDocument(app);

  await app.listen(config.get<number>('app.port') ?? 3006);
}
void bootstrap();
