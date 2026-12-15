import { validateEnv } from './env.validation';

const productionConfig = () => ({
  NODE_ENV: 'production',
  API_PORT: '3006',
  JWT_SECRET: 'jwt-secret-with-at-least-32-characters',
  JWT_EXPIRES_IN: '30d',
  BCRYPT_SALT_ROUNDS: '10',
  DATABASE_URL:
    'postgresql://postgres:database-password-with-32-characters@db:5432/rental',
  SETUP_TOKEN: 'setup-token-with-at-least-32-characters',
  TRUST_PROXY: '0',
});

describe('validateEnv production secrets', () => {
  it('接受满足强度要求的生产配置', () => {
    expect(validateEnv(productionConfig())).toEqual(productionConfig());
  });

  it.each(['JWT_SECRET', 'SETUP_TOKEN'] as const)(
    '拒绝低复杂度的 %s',
    (key) => {
      expect(() =>
        validateEnv({ ...productionConfig(), [key]: 'a'.repeat(32) }),
      ).toThrow(key);
    },
  );

  it.each(['JWT_SECRET', 'SETUP_TOKEN'] as const)('拒绝过短的 %s', (key) => {
    expect(() =>
      validateEnv({ ...productionConfig(), [key]: 'short' }),
    ).toThrow(key);
  });

  it('公寓运行角色与部署账号只能连接同一备份库', () => {
    const config = {
      ...productionConfig(),
      APARTMENT_MODE: 'true',
      COMPOSE_DATABASE_NAME: 'rental',
    };
    const url =
      'postgresql://runtime:database-password-with-32-characters@postgres:5432/rental';
    expect(validateEnv({ ...config, DATABASE_URL: url })).toBeDefined();
    for (const different of [
      url + '_snapshot',
      url.replace('@postgres', '@other'),
      url + '?database=other',
    ]) {
      expect(() => validateEnv({ ...config, DATABASE_URL: different })).toThrow(
        '备份和迁移',
      );
    }
  });

  it('拒绝数据库弱密码与非法代理配置', () => {
    expect(() =>
      validateEnv({
        ...productionConfig(),
        DATABASE_URL: 'postgresql://postgres:postgres@db:5432/rental',
      }),
    ).toThrow('DATABASE_URL');
    expect(() =>
      validateEnv({ ...productionConfig(), TRUST_PROXY: 'true' }),
    ).toThrow('TRUST_PROXY');
    expect(() =>
      validateEnv({ ...productionConfig(), TRUST_PROXY: '11' }),
    ).toThrow('TRUST_PROXY');
  });
});
