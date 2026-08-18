import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ChatOpenAI } from '@langchain/openai';
import { ILike, Not, Repository } from 'typeorm';
import { CreateProviderDto } from './dto/create-provider.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { Provider } from './entities/provider.entity';

/** LLM 提供商管理 */
@Injectable()
export class ProvidersService {
  constructor(
    @InjectRepository(Provider)
    private readonly providersRepository: Repository<Provider>,
  ) {}

  /** 列出提供商（apiKey 脱敏） */
  async list(): Promise<Provider[]> {
    const providers = await this.providersRepository.find({
      order: { createdAt: 'DESC' },
    });
    return providers.map((provider) => this.maskApiKey(provider));
  }

  /** 创建提供商，名称唯一（忽略大小写） */
  async create(
    data: CreateProviderDto,
  ): Promise<Provider> {
    await this.assertNameUnique(data.name);
    const provider = await this.providersRepository.save(
      this.providersRepository.create({
        ...data,
      } as Partial<Provider>),
    );
    return this.maskApiKey(provider);
  }

  /** 按 ID 获取提供商（apiKey 脱敏） */
  async getById(id: string): Promise<Provider> {
    return this.maskApiKey(await this.getRawById(id));
  }

  /** 更新提供商信息 */
  async update(
    id: string,
    data: UpdateProviderDto,
  ): Promise<void> {
    const provider = await this.getRawById(id);
    if (data.name && data.name !== provider.name) {
      await this.assertNameUnique(data.name, id);
    }
    await this.providersRepository.update(id, data);
  }

  /** 删除提供商（软删） */
  async remove(id: string): Promise<void> {
    await this.getRawById(id);
    await this.providersRepository.softDelete(id);
  }

  /** 基于提供商配置创建 langchain ChatModel 实例，overrides 可覆盖模型名等参数 */
  async getChatModel(
    id: string,
    overrides?: { model?: string; temperature?: number },
  ): Promise<ChatOpenAI> {
    const provider = await this.getRawById(id);
    return new ChatOpenAI({
      model: overrides?.model ?? provider.model,
      temperature: overrides?.temperature,
      apiKey: provider.apiKey,
      configuration: { baseURL: provider.baseUrl },
    });
  }

  /** 按 ID 获取提供商（含 apiKey，内部使用） */
  private async getRawById(
    id: string,
  ): Promise<Provider> {
    const provider = await this.providersRepository.findOne({
      where: { id },
    });
    if (!provider) throw new NotFoundException('提供商不存在');
    return provider;
  }

  /** 校验提供商名称唯一 */
  private async assertNameUnique(
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const duplicates = await this.providersRepository.count({
      where: {
        name: ILike(name),
        ...(excludeId ? { id: Not(excludeId) } : {}),
      },
    });
    if (duplicates > 0) throw new ConflictException('提供商名称已存在');
  }

  /** apiKey 脱敏：仅保留末 4 位 */
  private maskApiKey(provider: Provider): Provider {
    return {
      ...provider,
      apiKey: `****${provider.apiKey.slice(-4)}`,
    };
  }
}
