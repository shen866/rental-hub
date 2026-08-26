import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { AgentSeedService } from './agent-seed.service';
import { Agent } from './entities/agent.entity';
import { Provider } from './entities/provider.entity';
import {
  __resetEncryptionKeyCacheForTests,
  decryptSecret,
  isEncrypted,
} from './crypto.util';

const FIXED_SECRET = 'test-encryption-secret-for-seed-spec';

function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(secret).digest().subarray(0, 32);
}

describe('AgentSeedService', () => {
  let agentsRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let providersRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let configService: { get: jest.Mock };
  let service: AgentSeedService;

  beforeEach(async () => {
    __resetEncryptionKeyCacheForTests();
    agentsRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'a1', ...data })),
      save: jest.fn((data) => Promise.resolve({ id: 'a1', ...data })),
    };
    providersRepository = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'p1', ...data })),
      save: jest.fn((data) => Promise.resolve({ id: 'p1', ...data })),
    };
    configService = {
      get: jest.fn((key: string) =>
        key === 'app.jwtSecret' ? FIXED_SECRET : undefined,
      ),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentSeedService,
        { provide: getRepositoryToken(Agent), useValue: agentsRepository },
        {
          provide: getRepositoryToken(Provider),
          useValue: providersRepository,
        },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();
    service = module.get(AgentSeedService);
  });

  describe('onApplicationBootstrap', () => {
    it('不存在默认 Agent 时创建默认 Agent 和 Provider', async () => {
      agentsRepository.findOne.mockResolvedValue(null);
      providersRepository.findOne.mockResolvedValue(null);

      await service.onApplicationBootstrap();

      // 创建并保存 Provider
      expect(providersRepository.save).toHaveBeenCalledTimes(1);
      const savedProvider = providersRepository.save.mock.calls[0][0];
      expect(savedProvider.name).toBe('默认 LLM 提供商');
      expect(savedProvider.baseUrl).toBeTruthy();
      expect(savedProvider.model).toBeTruthy();

      // 创建并保存 Agent，且绑定到上面的 Provider
      expect(agentsRepository.save).toHaveBeenCalledTimes(1);
      const savedAgent = agentsRepository.save.mock.calls[0][0];
      expect(savedAgent.name).toBe('租房运营助手');
      expect(savedAgent.providerId).toBe('p1');
    });

    it('默认 Provider 的 apiKey 必须以加密形式入库（非明文占位）', async () => {
      agentsRepository.findOne.mockResolvedValue(null);
      providersRepository.findOne.mockResolvedValue(null);

      await service.onApplicationBootstrap();

      const savedProvider = providersRepository.save.mock.calls[0][0];
      expect(isEncrypted(savedProvider.apiKey)).toBe(true);
      // 解密后应得到占位 key 字符串
      expect(decryptSecret(savedProvider.apiKey, deriveKey(FIXED_SECRET))).toBe(
        'placeholder-set-in-ui',
      );
    });

    it('已存在默认 Agent 时跳过创建（幂等）', async () => {
      agentsRepository.findOne.mockResolvedValue({ id: 'a1' });

      await service.onApplicationBootstrap();

      expect(providersRepository.findOne).not.toHaveBeenCalled();
      expect(providersRepository.save).not.toHaveBeenCalled();
      expect(agentsRepository.save).not.toHaveBeenCalled();
    });

    it('不存在默认 Agent 但已存在默认 Provider 时复用现有 Provider', async () => {
      agentsRepository.findOne.mockResolvedValue(null);
      const existingProvider: Provider = {
        id: 'existing-p',
        name: '默认 LLM 提供商',
        baseUrl: 'https://example.com/v1',
        apiKey: 'enc:v1:aaa:bbb:ccc',
        model: 'custom-model',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
      providersRepository.findOne.mockResolvedValue(existingProvider);

      await service.onApplicationBootstrap();

      // 不应创建新 Provider
      expect(providersRepository.save).not.toHaveBeenCalled();
      // 但应创建 Agent 并绑定到现有的 Provider
      const savedAgent = agentsRepository.save.mock.calls[0][0];
      expect(savedAgent.providerId).toBe('existing-p');
    });

    it('完全不读取 agent.* 相关环境变量配置（迁移验证）', async () => {
      agentsRepository.findOne.mockResolvedValue({ id: 'a1' });
      await service.onApplicationBootstrap();
      // ConfigService 不应被请求 agent.* 旧配置键
      const requestedKeys = configService.get.mock.calls.map((c) => c[0]);
      expect(
        requestedKeys.filter((k) => String(k).startsWith('agent.default')),
      ).toEqual([]);
    });
  });
});
