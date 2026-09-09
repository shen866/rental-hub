import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { applyAppConfig, buildSwaggerDocument } from './app.setup';
import { DEFAULT_API_PORT } from './config/config.constants';

/** 应用启动：helmet 安全头、CORS 白名单、全局前缀/Swagger（app.setup）与端口监听 */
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
