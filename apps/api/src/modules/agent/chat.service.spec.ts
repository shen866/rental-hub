import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AgentsService } from './agents.service';
import { ChatService } from './chat.service';
import { Conversation } from './entities/conversation.entity';
import { Message, MessageRole } from './entities/message.entity';
import { ProvidersService } from './providers.service';
import { RentalToolsService } from './tools/rental-tools.service';

const invokeMock = jest.fn();
jest.mock('@langchain/langgraph/prebuilt', () => ({
  createReactAgent: jest.fn(() => ({ invoke: invokeMock })),
}));

describe('ChatService', () => {
  let service: ChatService;
  let conversationsRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let messagesRepository: {
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let agentsService: { getById: jest.Mock };
  let providersService: { getChatModel: jest.Mock };

  const conversation = {
    id: 'c1',
    agentId: 'a1',
    title: null,
  };
  const agent = {
    id: 'a1',
    name: '租房助手',
    description: null,
    systemPrompt: '你是租房助手',
    providerId: 'p1',
    temperature: 0.7,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  beforeEach(async () => {
    invokeMock.mockReset();
    conversationsRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'c1', ...data })),
      update: jest.fn(),
    };
    messagesRepository = {
      find: jest.fn(),
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'm1', ...data })),
    };
    agentsService = { getById: jest.fn().mockResolvedValue(agent) };
    providersService = { getChatModel: jest.fn().mockResolvedValue({}) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatService,
        {
          provide: getRepositoryToken(Conversation),
          useValue: conversationsRepository,
        },
        { provide: getRepositoryToken(Message), useValue: messagesRepository },
        { provide: AgentsService, useValue: agentsService },
        { provide: ProvidersService, useValue: providersService },
        {
          provide: RentalToolsService,
          useValue: { buildTools: jest.fn().mockReturnValue([]) },
        },
      ],
    }).compile();
    service = module.get(ChatService);
  });

  describe('listConversations', () => {
    it('返回会话，可按 Agent 过滤', async () => {
      conversationsRepository.find.mockResolvedValue([conversation]);
      await service.listConversations('a1');
      expect(conversationsRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { agentId: 'a1' } }),
      );
    });

    it('未指定 Agent 时返回全部会话', async () => {
      conversationsRepository.find.mockResolvedValue([conversation]);
      await service.listConversations();
      expect(conversationsRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });
  });

  describe('createConversation', () => {
    it('Agent 存在时创建成功', async () => {
      const result = await service.createConversation({ agentId: 'a1' });
      expect(result.id).toBe('c1');
      expect(agentsService.getById).toHaveBeenCalledWith('a1');
    });

    it('Agent 不存在时抛出 404', async () => {
      agentsService.getById.mockRejectedValue(
        new NotFoundException('Agent 不存在'),
      );
      await expect(
        service.createConversation({ agentId: 'a1' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('listMessages', () => {
    it('会话不存在时抛出 404', async () => {
      conversationsRepository.findOne.mockResolvedValue(null);
      await expect(service.listMessages('c1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('sendMessage', () => {
    it('持久化用户消息与回复，首条消息生成标题', async () => {
      conversationsRepository.findOne.mockResolvedValue(conversation);
      messagesRepository.find.mockResolvedValue([]);
      invokeMock.mockResolvedValue({
        messages: [{ content: '你好，有什么可以帮你？' }],
      });

      const reply = await service.sendMessage('c1', '你好');

      expect(reply.role).toBe(MessageRole.ASSISTANT);
      expect(reply.content).toBe('你好，有什么可以帮你？');
      // 用户消息 + 助手回复各保存一次
      expect(messagesRepository.save).toHaveBeenCalledTimes(2);
      expect(messagesRepository.save).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ role: MessageRole.USER, content: '你好' }),
      );
      // 首条消息生成标题
      expect(conversationsRepository.update).toHaveBeenCalledWith('c1', {
        title: '你好',
      });
      // invoke 入参：系统提示词 + 用户消息
      const invokedMessages = invokeMock.mock.calls[0][0].messages as Array<{
        content: string;
      }>;
      expect(invokedMessages.map((m) => m.content)).toEqual([
        '你是租房助手',
        '你好',
      ]);
    });

    it('携带历史消息一起送入 langgraph', async () => {
      conversationsRepository.findOne.mockResolvedValue({
        ...conversation,
        title: '已有标题',
      });
      messagesRepository.find.mockResolvedValue([
        { role: MessageRole.USER, content: '你好' },
        { role: MessageRole.ASSISTANT, content: '你好呀' },
      ]);
      invokeMock.mockResolvedValue({ messages: [{ content: '继续' }] });

      await service.sendMessage('c1', '再聊聊');

      const invokedMessages = invokeMock.mock.calls[0][0].messages as Array<{
        content: string;
      }>;
      expect(invokedMessages.map((m) => m.content)).toEqual([
        '你是租房助手',
        '你好',
        '你好呀',
        '再聊聊',
      ]);
      // 已有标题时不覆盖
      expect(conversationsRepository.update).toHaveBeenCalledWith('c1', {});
    });

    it('会话不存在时抛出 404', async () => {
      conversationsRepository.findOne.mockResolvedValue(null);
      await expect(service.sendMessage('c1', '你好')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('按 Agent 的温度创建模型', async () => {
      conversationsRepository.findOne.mockResolvedValue(conversation);
      messagesRepository.find.mockResolvedValue([]);
      invokeMock.mockResolvedValue({ messages: [{ content: 'ok' }] });

      await service.sendMessage('c1', '你好');

      expect(providersService.getChatModel).toHaveBeenCalledWith('p1', {
        temperature: 0.7,
      });
    });
  });
});
