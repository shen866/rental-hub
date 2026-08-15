import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AgentsService } from './agents.service';
import { Agent } from './entities/agent.entity';
import { ProvidersService } from './providers.service';

describe('AgentsService', () => {
  let service: AgentsService;
  let agentsRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let providersService: { getById: jest.Mock };

  const rawAgent = {
    id: 'a1',
    organizationId: 'org1',
    name: '租房助手',
    systemPrompt: '你是租房助手',
    providerId: 'p1',
    temperature: 0.7,
  };

  beforeEach(async () => {
    agentsRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      count: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'a1', ...data })),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    providersService = { getById: jest.fn().mockResolvedValue({ id: 'p1' }) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentsService,
        { provide: getRepositoryToken(Agent), useValue: agentsRepository },
        { provide: ProvidersService, useValue: providersService },
      ],
    }).compile();
    service = module.get(AgentsService);
  });

  describe('list', () => {
    it('按组织返回 Agent 列表', async () => {
      agentsRepository.find.mockResolvedValue([rawAgent]);
      const result = await service.list('org1');
      expect(agentsRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: 'org1' } }),
      );
      expect(result).toHaveLength(1);
    });
  });

  describe('create', () => {
    const dto = {
      name: '租房助手',
      systemPrompt: '你是租房助手',
      providerId: 'p1',
    };

    it('名称可用且 provider 存在时创建成功', async () => {
      agentsRepository.count.mockResolvedValue(0);
      const agent = await service.create('org1', dto);
      expect(agent.id).toBe('a1');
      expect(providersService.getById).toHaveBeenCalledWith('org1', 'p1');
      expect(agentsRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org1', name: dto.name }),
      );
    });

    it('名称在组织内重复（忽略大小写）时抛出 409', async () => {
      agentsRepository.count.mockResolvedValue(1);
      await expect(service.create('org1', dto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('provider 不存在时抛出 404', async () => {
      agentsRepository.count.mockResolvedValue(0);
      providersService.getById.mockRejectedValue(
        new NotFoundException('提供商不存在'),
      );
      await expect(service.create('org1', dto)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getById', () => {
    it('不存在时抛出 404', async () => {
      agentsRepository.findOne.mockResolvedValue(null);
      await expect(service.getById('org1', 'a1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('换绑 provider 时校验新 provider 属于本组织', async () => {
      agentsRepository.findOne.mockResolvedValue(rawAgent);
      await service.update('org1', 'a1', { providerId: 'p2' });
      expect(providersService.getById).toHaveBeenCalledWith('org1', 'p2');
      expect(agentsRepository.update).toHaveBeenCalledWith('a1', {
        providerId: 'p2',
      });
    });

    it('改名为已存在名称时抛出 409', async () => {
      agentsRepository.findOne.mockResolvedValue(rawAgent);
      agentsRepository.count.mockResolvedValue(1);
      await expect(
        service.update('org1', 'a1', { name: '账单助手' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('remove', () => {
    it('存在时软删除', async () => {
      agentsRepository.findOne.mockResolvedValue(rawAgent);
      await service.remove('org1', 'a1');
      expect(agentsRepository.softDelete).toHaveBeenCalledWith('a1');
    });

    it('不存在时抛出 404', async () => {
      agentsRepository.findOne.mockResolvedValue(null);
      await expect(service.remove('org1', 'a1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
