import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ChatOpenAI } from '@langchain/openai';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Provider } from './entities/provider.entity';
import { ProvidersService } from './providers.service';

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

  const rawProvider = {
    id: 'p1',
    organizationId: 'org1',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-test-12345678',
    model: 'gpt-4o-mini',
  };

  beforeEach(async () => {
    providersRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'p1', ...data })),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProvidersService,
        {
          provide: getRepositoryToken(Provider),
          useValue: providersRepository,
        },
      ],
    }).compile();
    service = module.get(ProvidersService);
  });

  describe('list', () => {
    it('按组织返回提供商且 apiKey 脱敏', async () => {
      providersRepository.find.mockResolvedValue([rawProvider]);
      const result = await service.list('org1');
      expect(providersRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: 'org1' } }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].apiKey).toBe('****5678');
    });
  });

  describe('create', () => {
    const dto = {
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-test-12345678',
      model: 'gpt-4o-mini',
    };

    it('名称可用时创建成功', async () => {
      providersRepository.count.mockResolvedValue(0);
      const provider = await service.create('org1', dto);
      expect(provider.id).toBe('p1');
      expect(providersRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org1', name: dto.name }),
      );
    });

    it('名称在组织内重复（忽略大小写）时抛出 409', async () => {
      providersRepository.count.mockResolvedValue(1);
      await expect(service.create('org1', dto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('getById', () => {
    it('存在时返回脱敏后的提供商', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      const provider = await service.getById('org1', 'p1');
      expect(provider.name).toBe('OpenAI');
      expect(provider.apiKey).toBe('****5678');
    });

    it('不存在时抛出 404', async () => {
      providersRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('org1', 'p1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('名称不变时直接更新', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.update('org1', 'p1', { model: 'gpt-4o' });
      expect(providersRepository.count).not.toHaveBeenCalled();
      expect(providersRepository.update).toHaveBeenCalledWith('p1', {
        model: 'gpt-4o',
      });
    });

    it('改名为已存在名称时抛出 409', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      providersRepository.count.mockResolvedValue(1);
      await expect(
        service.update('org1', 'p1', { name: 'DeepSeek' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('remove', () => {
    it('存在时软删除', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      await service.remove('org1', 'p1');
      expect(providersRepository.softDelete).toHaveBeenCalledWith('p1');
    });

    it('不存在时抛出 404', async () => {
      providersRepository.findOne.mockResolvedValue(null);
      await expect(service.remove('org1', 'p1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getChatModel', () => {
    it('按提供商配置创建 ChatOpenAI 实例', async () => {
      providersRepository.findOne.mockResolvedValue(rawProvider);
      const model = await service.getChatModel('org1', 'p1');
      expect(model).toBeInstanceOf(ChatOpenAI);
      expect(model.model).toBe('gpt-4o-mini');
    });

    it('提供商不存在时抛出 404', async () => {
      providersRepository.findOne.mockResolvedValue(null);
      await expect(service.getChatModel('org1', 'p1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
