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
import { RentalToolsService } from './tools/rental-tools.service';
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
    private readonly rentalToolsService: RentalToolsService,
  ) {}

  /** 列出会话（可按 Agent 过滤） */
  async listConversations(
    agentId?: string,
  ): Promise<Conversation[]> {
    return this.conversationsRepository.find({
      where: { ...(agentId ? { agentId } : {}) },
      order: { updatedAt: 'DESC' },
    });
  }

  /** 创建会话 */
  async createConversation(
    data: CreateConversationDto,
  ): Promise<Conversation> {
    await this.agentsService.getById(data.agentId);
    return this.conversationsRepository.save(
      this.conversationsRepository.create({
        ...data,
      } as Partial<Conversation>),
    );
  }

  /** 列出会话内的消息（按时间正序） */
  async listMessages(
    conversationId: string,
  ): Promise<Message[]> {
    await this.getConversationById(conversationId);
    return this.messagesRepository.find({
      where: { conversationId },
      order: { createdAt: 'ASC' },
    });
  }

  /** 发送消息：经 langgraph 执行 Agent，持久化用户消息与回复 */
  async sendMessage(
    conversationId: string,
    content: string,
  ): Promise<Message> {
    const conversation = await this.getConversationById(
      conversationId,
    );
    const agent = await this.agentsService.getById(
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

    const reply = await this.runAgent(agent, [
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
    agent: Agent,
    messages: Message[],
  ): Promise<string> {
    const llm = await this.providersService.getChatModel(
      agent.providerId,
      { temperature: agent.temperature },
    );
    const tools = this.rentalToolsService.buildTools();
    const runnable = createReactAgent({ llm, tools });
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

  /** 按 ID 获取会话 */
  private async getConversationById(
    id: string,
  ): Promise<Conversation> {
    const conversation = await this.conversationsRepository.findOne({
      where: { id },
    });
    if (!conversation) throw new NotFoundException('会话不存在');
    return conversation;
  }
}
