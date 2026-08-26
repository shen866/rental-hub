import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { Provider } from './entities/provider.entity';
import {
  ProvidersService,
  isProviderApiKeyEncrypted,
} from './providers.service';
import {
  __resetEncryptionKeyCacheForTests,
  decryptSecret,
  encryptSecret,
} from './crypto.util';

const invokeMock = jest.fn();
const chatOpenAiCtorMock = jest.fn();
jest.mock('@langchain/openai', () => ({
  ChatOpenAI: jest.fn((...args) => {
    chatOpenAiCtorMock(...args);
    return { invoke: invokeMock };
  }),
}));

const FIXED_SECRET = 'test-encryption-secret-for-providers-spec';

/** 复刻 crypto.util.resolveEncryptionKey 在 env=JWT_SECRET 时的派生逻辑，供测试断言 */
function deriveKey(secret: string): Buffer {
  return createHash('sha256').update(secret).digest().subarray(0, 32);
}

describe('ProvidersService', () => {
  let service: ProvidersService;
  let providersRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let configService: { get: jest.Mock };

  const plainApiKey = 'sk-test-12345678';
  const encryptedApiKey = encryptSecret(plainApiKey, deriveKey(FIXED_SECRET));

  const rawProvider: Provider = {
    id: 'p1',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: encryptedApiKey,
    model: 'gpt-4o-mini',
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  beforeEach(async () => {
    __resetEncryptionKeyCacheForTests();
    chatOpenAiCtorMock.mockReset();
    invokeMock.mockReset();

    providersRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ ...rawProvider, ...data })),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    configService = {
      get: jest.fn((key: string) =>
        key === 'app.jwtSecret' ? FIXED_SECRET : undefined,
      ),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProvidersService,
        {
          provide: getRepositoryToken(Provider),
          useValue: providersRepository,
        },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();
    service = module.get(ProvidersService);
  });

  describe('list', () => {
    it('返回提供商且 apiKey 解密后脱敏', async () => {
      providersRepository.find.mockResolvedValue([rawProvider]);
      const result = await service.list();
      expect(result).toHaveLength(1);
      expect(result[0].apiKey).toBe('****5678');
    });
  });

  describe('create', () => {
    const dto = {
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: plainApiKey,
      model: 'gpt-4o-mini',
    };

    it('名称可用时创建成功并加密 apiKey 入库', async () => {
      providersRepository.count.mockResolvedValue(0);
      const provider = await service.create(dto);
      expect(provider.id).toBe('p1');
      // 传给 repository.save 的 apiKey 必须是加密后的值（非明文）
      const savedPayload = providersRepository.save.mock.calls[0][0];
      expect(savedPayload.apiKey).not.toBe(plainApiKey);
      expect(isProviderApiKeyEncrypted(savedPayload.apiKey)).toBe(true);
      // 解密后能还原为明文
      expect(decryptSecret(savedPayload.apiKey, deriveKey(FIXED_SECRET))).toBe(
        plainApiKey,
      );
      // 返回给调用方的 apiKey 应已脱敏
      expect(provider.apiKey).toBe('****5678');
    });

    it('名称重复时抛出 409', async () => {
      providersRepository.count.mockResolvedValue(1);
      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });
  });

  describe('getById', () => {
    it('存在时返回脱敏后的提供商', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      const provider = await service.getById('p1');
      expect(provider.name).toBe('OpenAI');
      expect(provider.apiKey).toBe('****5678');
    });

    it('不存在时抛出 404', async () => {
      providersRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('p1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('名称不变时直接更新其他字段', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.update('p1', { model: 'gpt-4o' });
      expect(providersRepository.count).not.toHaveBeenCalled();
      expect(providersRepository.update).toHaveBeenCalledWith('p1', {
        model: 'gpt-4o',
      });
    });

    it('改名为已存在名称时抛出 409', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      providersRepository.count.mockResolvedValue(1);
      await expect(service.update('p1', { name: 'DeepSeek' })).rejects.toThrow(
        ConflictException,
      );
    });

    it('提交新 apiKey 时加密后入库', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.update('p1', { apiKey: 'sk-new-9999' });
      const updatePayload = providersRepository.update.mock.calls[0][1];
      expect(isProviderApiKeyEncrypted(updatePayload.apiKey)).toBe(true);
      expect(updatePayload.apiKey).not.toBe('sk-new-9999');
    });

    it('提交脱敏占位 apiKey 时保持原值不变', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.update('p1', { apiKey: '****5678' });
      const updatePayload = providersRepository.update.mock.calls[0][1];
      expect(updatePayload.apiKey).toBeUndefined();
    });

    it('提交空 apiKey 时保持原值不变', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.update('p1', { apiKey: '' });
      const updatePayload = providersRepository.update.mock.calls[0][1];
      expect(updatePayload.apiKey).toBeUndefined();
    });
  });

  describe('remove', () => {
    it('存在时软删除', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.remove('p1');
      expect(providersRepository.softDelete).toHaveBeenCalledWith('p1');
    });

    it('不存在时抛出 404', async () => {
      providersRepository.findOne.mockResolvedValue(null);
      await expect(service.remove('p1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getChatModel', () => {
    it('按提供商配置创建 ChatOpenAI 实例并解密 apiKey', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.getChatModel('p1', { temperature: 0.5 });
      expect(chatOpenAiCtorMock).toHaveBeenCalledTimes(1);
      const ctorArgs = chatOpenAiCtorMock.mock.calls[0][0];
      expect(ctorArgs.apiKey).toBe(plainApiKey); // 解密后的明文
      expect(ctorArgs.model).toBe('gpt-4o-mini');
      expect(ctorArgs.temperature).toBe(0.5);
      expect(ctorArgs.configuration.baseURL).toBe('https://api.openai.com/v1');
    });

    it('提供商不存在时抛出 404', async () => {
      providersRepository.findOne.mockResolvedValue(null);
      await expect(service.getChatModel('p1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('verifyConfig', () => {
    const input = {
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
    };

    it('LLM 调用成功时返回 ok=true 并附上延迟', async () => {
      invokeMock.mockResolvedValue({ content: 'pong' });
      const result = await service.verifyConfig(input);
      expect(result.ok).toBe(true);
      expect(result.message).toContain('验证成功');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('LLM 调用抛错时返回 ok=false 与错误信息', async () => {
      invokeMock.mockRejectedValue(new Error('401 Unauthorized'));
      const result = await service.verifyConfig(input);
      expect(result.ok).toBe(false);
      expect(result.message).toContain('401 Unauthorized');
    });

    it('调用时使用 maxTokens=1 以最小化 token 消耗', async () => {
      invokeMock.mockResolvedValue({ content: 'pong' });
      await service.verifyConfig(input);
      const ctorArgs = chatOpenAiCtorMock.mock.calls[0][0];
      expect(ctorArgs.maxTokens).toBe(1);
      expect(ctorArgs.apiKey).toBe('sk-test');
      expect(ctorArgs.configuration.baseURL).toBe(input.baseUrl);
    });
  });

  describe('verifyById', () => {
    it('存在时基于数据库配置执行验证', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      invokeMock.mockResolvedValue({ content: 'pong' });
      const result = await service.verifyById('p1');
      expect(result.ok).toBe(true);
      // ChatOpenAI 应收到解密后的明文 apiKey
      const ctorArgs = chatOpenAiCtorMock.mock.calls[0][0];
      expect(ctorArgs.apiKey).toBe(plainApiKey);
    });

    it('不存在时抛出 404', async () => {
      providersRepository.findOne.mockResolvedValue(null);
      await expect(service.verifyById('p1')).rejects.toThrow(NotFoundException);
    });
  });
});
