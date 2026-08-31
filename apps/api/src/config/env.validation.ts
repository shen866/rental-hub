import { z } from 'zod';

const DEV_SECRET = 'rental-hub-example-signing-key-for-development-only';

/**
 * 运行时环境变量校验（生产部署时强制拦截不合规配置）。
 *
 * 校验规则：
 * - 基础类型/格式必须合法（端口、数字、布尔字符串等）
 * - 生产环境额外强制：JWT_SECRET 不能是开发默认值、DATABASE_URL 必须是 postgresql、禁止 synchronize
 *
 * 该函数由 ConfigModule.forRoot({ validate }) 在 NestJS 启动时调用；
 * 只校验不转换，具体类型转换仍由 app.config.ts / database.config.ts 负责。
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const schema = z
    .object({
      NODE_ENV: z
        .enum(['development', 'production', 'test'])
        .default('development'),
      API_PORT: z.string().regex(/^\d+$/, '必须是数字').default('3006'),
      JWT_SECRET: z.string().min(1, '不能为空'),
      JWT_EXPIRES_IN: z.string().min(1, '不能为空').default('30d'),
      BCRYPT_SALT_ROUNDS: z.string().regex(/^\d+$/, '必须是数字').default('10'),
      CORS_ORIGINS: z.string().optional(),
      DATABASE_URL: z.string().min(1, '不能为空'),
      DB_SYNCHRONIZE: z.enum(['true', 'false']).optional(),
      SETUP_TOKEN: z.string().optional(),
      TEST_DATABASE_URL: z.string().optional(),
      VITE_API_TARGET: z.string().optional(),
    })
    .refine(
      (data) =>
        data.NODE_ENV !== 'production' || data.JWT_SECRET !== DEV_SECRET,
      {
        message: '生产环境 JWT_SECRET 不能为开发默认值',
        path: ['JWT_SECRET'],
      },
    )
    .refine(
      (data) =>
        data.NODE_ENV !== 'production' ||
        data.DATABASE_URL.startsWith('postgresql://'),
      {
        message: '生产环境 DATABASE_URL 必须使用 postgresql:// 协议',
        path: ['DATABASE_URL'],
      },
    )
    .refine(
      (data) =>
        data.NODE_ENV !== 'production' || data.DB_SYNCHRONIZE !== 'true',
      {
        message: '生产环境禁止开启 DB_SYNCHRONIZE',
        path: ['DB_SYNCHRONIZE'],
      },
    );

  const result = schema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `[${issue.path.join('.')}] ${issue.message}`,
    );
    throw new Error(`环境变量校验失败:\n${issues.join('\n')}`);
  }

  return config;
}
