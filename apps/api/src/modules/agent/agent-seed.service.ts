import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Agent } from './entities/agent.entity';
import { Provider } from './entities/provider.entity';

const DEFAULT_AGENT_NAME = '租房运营助手';
const DEFAULT_AGENT_DESCRIPTION = '默认 AI 助手，可查询公寓、租客、租约、账单等运营信息';
const DEFAULT_SYSTEM_PROMPT = `你是一名专业的租房运营管理 AI 助手，服务于公寓租赁管理系统。

## 核心能力（三大场景）

### 场景一：快速统计与汇总
- 快速 KPI：应收、已收、逾期、入住率等（支持本月/上月/本年）
- 入住率分析：按公寓展示出租情况
- 逾期账单明细：按逾期天数筛选催缴清单
- 收入分布：各公寓的应收、毛利对比

### 场景二：关联数据查询
- 公寓全状态：房间→租客→租约→账单 一站式查询
- 租约详情：租客信息+账单历史+费用明细
- 到期预警：即将到期的租约（默认 30 天内）
- 全局搜索：按关键词搜租客、房间、公寓

### 场景三：操作引导
- 租约生命周期：根据当前状态给出下一步操作建议
- 账单操作指南：生成、收款、逾期处理的步骤指引
- 写操作（生成账单、收款、抄表）可直接执行，需在回复中明确告知用户操作结果

## 回复规范
- 用中文回答，简洁、专业、准确
- 数据统计结果用结构化列表呈现
- 操作引导用步骤编号呈现
- 执行写操作前，先向用户确认参数；执行后反馈明确结果
- 遇到无法处理的请求，建议用户联系管理员`;

const DEFAULT_PROVIDER_NAME = '默认 LLM 提供商';
const DEFAULT_PROVIDER_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_PROVIDER_MODEL = 'gpt-4o-mini';

/** Agent 默认数据初始化：启动时确保有默认 Agent 和 Provider */
@Injectable()
export class AgentSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AgentSeedService.name);

  constructor(
    @InjectRepository(Provider)
    private readonly providersRepository: Repository<Provider>,
    @InjectRepository(Agent)
    private readonly agentsRepository: Repository<Agent>,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const defaultApiKey =
      this.configService.get<string>('agent.defaultApiKey') ?? '';
    const defaultBaseUrl =
      this.configService.get<string>('agent.defaultBaseUrl') ??
      DEFAULT_PROVIDER_BASE_URL;
    const defaultModel =
      this.configService.get<string>('agent.defaultModel') ??
      DEFAULT_PROVIDER_MODEL;

    await this.ensureDefaultAgent(
      defaultApiKey,
      defaultBaseUrl,
      defaultModel,
    );

    this.logger.log('Agent 默认数据初始化完成');
  }

  private async ensureDefaultAgent(
    apiKey: string,
    baseUrl: string,
    model: string,
  ): Promise<void> {
    const existingAgent = await this.agentsRepository.findOne({
      where: { name: DEFAULT_AGENT_NAME },
    });
    if (existingAgent) return;

    let provider = await this.findOrCreateDefaultProvider(
      apiKey,
      baseUrl,
      model,
    );

    const agent = this.agentsRepository.create({
      name: DEFAULT_AGENT_NAME,
      description: DEFAULT_AGENT_DESCRIPTION,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      providerId: provider.id,
      temperature: 0.7,
    });
    await this.agentsRepository.save(agent);
    this.logger.log('已创建默认 Agent');
  }

  private async findOrCreateDefaultProvider(
    apiKey: string,
    baseUrl: string,
    model: string,
  ): Promise<Provider> {
    const existing = await this.providersRepository.findOne({
      where: { name: DEFAULT_PROVIDER_NAME },
    });
    if (existing) return existing;

    const provider = this.providersRepository.create({
      name: DEFAULT_PROVIDER_NAME,
      baseUrl,
      apiKey: apiKey || 'placeholder-set-in-ui',
      model,
    });
    return this.providersRepository.save(provider);
  }
}