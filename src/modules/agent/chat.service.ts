import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { Repository } from 'typeorm';
import { AgentsService } from './agents.service';
import { ProvidersService } from './providers.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { Agent } from './entities/agent.entity';
import { Conversation } from './entities/conversation.entity';
import { Message, MessageRole } from './entities/message.entity';

/** 对话运行时：会话管理 + 基于 langgraph 的 Agent 执行 */
@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(Conversation)
    private readonly conversationsRepository: Repository<Conversation>,
    @InjectRepository(Message)
    private readonly messagesRepository: Repository<Message>,
    private readonly agentsService: AgentsService,
    private readonly providersService: ProvidersService,
  ) {}

  /** 按组织列出会话（可按 Agent 过滤） */
  async listConversations(
    organizationId: string,
    agentId?: string,
  ): Promise<Conversation[]> {
    return this.conversationsRepository.find({
      where: { organizationId, ...(agentId ? { agentId } : {}) },
      order: { updatedAt: 'DESC' },
    });
  }

  /** 创建会话 */
  async createConversation(
    organizationId: string,
    data: CreateConversationDto,
  ): Promise<Conversation> {
    await this.agentsService.getById(organizationId, data.agentId);
    return this.conversationsRepository.save(
      this.conversationsRepository.create({
        ...data,
        organizationId,
      } as Partial<Conversation>),
    );
  }

  /** 列出会话内的消息（按时间正序） */
  async listMessages(
    organizationId: string,
    conversationId: string,
  ): Promise<Message[]> {
    await this.getConversationById(organizationId, conversationId);
    return this.messagesRepository.find({
      where: { conversationId },
      order: { createdAt: 'ASC' },
    });
  }

  /** 发送消息：经 langgraph 执行 Agent，持久化用户消息与回复 */
  async sendMessage(
    organizationId: string,
    conversationId: string,
    content: string,
  ): Promise<Message> {
    const conversation = await this.getConversationById(
      organizationId,
      conversationId,
    );
    const agent = await this.agentsService.getById(
      organizationId,
      conversation.agentId,
    );
    const history = await this.messagesRepository.find({
      where: { conversationId },
      order: { createdAt: 'ASC' },
    });

    const userMessage = await this.messagesRepository.save(
      this.messagesRepository.create({
        conversationId,
        role: MessageRole.USER,
        content,
      }),
    );

    const reply = await this.runAgent(organizationId, agent, [
      ...history,
      userMessage,
    ]);

    const assistantMessage = await this.messagesRepository.save(
      this.messagesRepository.create({
        conversationId,
        role: MessageRole.ASSISTANT,
        content: reply,
      }),
    );

    // 首条消息且未命名时，用消息前 20 字作为标题
    if (!conversation.title && history.length === 0) {
      await this.conversationsRepository.update(conversationId, {
        title: content.slice(0, 20),
      });
    } else {
      // 触发 updatedAt 刷新，让会话按最近活跃排序
      await this.conversationsRepository.update(conversationId, {});
    }

    return assistantMessage;
  }

  /** 组装并执行 langgraph agent，返回助手文本回复 */
  private async runAgent(
    organizationId: string,
    agent: Agent,
    messages: Message[],
  ): Promise<string> {
    const llm = await this.providersService.getChatModel(
      organizationId,
      agent.providerId,
      { temperature: agent.temperature },
    );
    const runnable = createReactAgent({ llm, tools: [] });
    const result = await runnable.invoke({
      messages: this.toLangChainMessages(agent.systemPrompt, messages),
    });
    const last = result.messages[result.messages.length - 1];
    return this.extractText(last);
  }

  /** 持久化消息 → langchain 消息序列（最前面补系统提示词） */
  private toLangChainMessages(
    systemPrompt: string,
    messages: Message[],
  ): BaseMessage[] {
    const converted = messages.map((message) =>
      message.role === MessageRole.USER
        ? new HumanMessage(message.content)
        : new AIMessage(message.content),
    );
    return [new SystemMessage(systemPrompt), ...converted];
  }

  /** 从 langchain 消息中提取纯文本（兼容内容块格式） */
  private extractText(message: BaseMessage): string {
    if (typeof message.content === 'string') return message.content;
    return message.content
      .filter(
        (block): block is { type: 'text'; text: string } =>
          typeof block === 'object' &&
          block !== null &&
          'type' in block &&
          block.type === 'text',
      )
      .map((block) => block.text)
      .join('');
  }

  /** 按 ID 获取组织内的会话 */
  private async getConversationById(
    organizationId: string,
    id: string,
  ): Promise<Conversation> {
    const conversation = await this.conversationsRepository.findOne({
      where: { id, organizationId },
    });
    if (!conversation) throw new NotFoundException('会话不存在');
    return conversation;
  }
}
