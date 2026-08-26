import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { ChatOpenAI } from '@langchain/openai';
import { ILike, Not, Repository } from 'typeorm';
import { CreateProviderDto } from './dto/create-provider.dto';
import { ProviderVerifyResultDto } from './dto/provider-verify-result.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { VerifyProviderDto } from './dto/verify-provider.dto';
import { Provider } from './entities/provider.entity';
import {
  decryptSecret,
  encryptSecret,
  isEncrypted,
  maskApiKey,
  resolveEncryptionKey,
} from './crypto.util';

/** 输入字段为脱敏占位值或空时视为「保持原值不变」 */
const MASK_PREFIX = '****';

/** LLM 提供商管理：作为系统级配置模块，支持存储、读取、更新、验证与密钥加密 */
@Injectable()
export class ProvidersService {
  private readonly cryptoKey: Buffer;

  constructor(
    @InjectRepository(Provider)
    private readonly providersRepository: Repository<Provider>,
    private readonly configService: ConfigService,
  ) {
    this.cryptoKey = resolveEncryptionKey(this.configService);
  }

  /** 列出提供商（apiKey 解密后脱敏） */
  async list(): Promise<Provider[]> {
    const providers = await this.providersRepository.find({
      order: { createdAt: 'DESC' },
    });
    return providers.map((provider) => this.toMasked(provider));
  }

  /** 创建提供商，名称唯一（忽略大小写）；apiKey 加密后入库 */
  async create(data: CreateProviderDto): Promise<Provider> {
    await this.assertNameUnique(data.name);
    const provider = await this.providersRepository.save(
      this.providersRepository.create({
        name: data.name,
        baseUrl: data.baseUrl,
        apiKey: encryptSecret(data.apiKey, this.cryptoKey),
        model: data.model,
      } as Partial<Provider>),
    );
    return this.toMasked(provider);
  }

  /** 按 ID 获取提供商（apiKey 脱敏） */
  async getById(id: string): Promise<Provider> {
    return this.toMasked(await this.getRawById(id));
  }

  /** 更新提供商信息；apiKey 为脱敏占位或空时保持不变，否则加密入库 */
  async update(id: string, data: UpdateProviderDto): Promise<void> {
    const provider = await this.getRawById(id);
    if (data.name && data.name !== provider.name) {
      await this.assertNameUnique(data.name, id);
    }

    const updates: Partial<Provider> = { ...data };
    if (this.isApiKeyUnchanged(data.apiKey)) {
      delete updates.apiKey;
    } else if (data.apiKey) {
      updates.apiKey = encryptSecret(data.apiKey, this.cryptoKey);
    }
    await this.providersRepository.update(id, updates);
  }

  /** 删除提供商（软删） */
  async remove(id: string): Promise<void> {
    await this.getRawById(id);
    await this.providersRepository.softDelete(id);
  }

  /** 基于已保存的提供商配置创建 langchain ChatModel 实例（解密 apiKey） */
  async getChatModel(
    id: string,
    overrides?: { model?: string; temperature?: number },
  ): Promise<ChatOpenAI> {
    const provider = await this.getRawById(id);
    return new ChatOpenAI({
      model: overrides?.model ?? provider.model,
      temperature: overrides?.temperature,
      apiKey: decryptSecret(provider.apiKey, this.cryptoKey),
      configuration: { baseURL: provider.baseUrl },
    });
  }

  /** 验证已保存的提供商：基于数据库配置执行一次最小调用 */
  async verifyById(id: string): Promise<ProviderVerifyResultDto> {
    const provider = await this.getRawById(id);
    return this.verifyConfig({
      baseUrl: provider.baseUrl,
      apiKey: decryptSecret(provider.apiKey, this.cryptoKey),
      model: provider.model,
    });
  }

  /** 验证未保存的配置：用于新建/编辑前的连通性预检 */
  async verifyConfig(
    input: VerifyProviderDto,
  ): Promise<ProviderVerifyResultDto> {
    const startedAt = Date.now();
    try {
      const model = new ChatOpenAI({
        model: input.model,
        apiKey: input.apiKey,
        configuration: { baseURL: input.baseUrl },
        maxTokens: 1,
      });
      await model.invoke([{ role: 'user', content: 'ping' }]);
      return {
        ok: true,
        message: '验证成功：提供商配置可用',
        latencyMs: Date.now() - startedAt,
      };
    } catch (error) {
      return {
        ok: false,
        message: `验证失败：${this.extractErrorMessage(error)}`,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  /** 按 ID 获取提供商（含加密 apiKey，仅内部使用） */
  private async getRawById(id: string): Promise<Provider> {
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

  /** 判断提交的 apiKey 是否为脱敏占位值或空（应保持不变） */
  private isApiKeyUnchanged(apiKey: string | undefined): boolean {
    return !apiKey || apiKey.startsWith(MASK_PREFIX);
  }

  /** 解密并脱敏 apiKey，其他字段原样返回 */
  private toMasked(provider: Provider): Provider {
    return {
      ...provider,
      apiKey: maskApiKey(provider.apiKey, this.cryptoKey),
    };
  }

  /** 从未知错误中提取可读信息 */
  private extractErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    return 'unknown error';
  }
}

/** 仅供测试使用：检查字符串是否为加密值（避免直接导出 isEncrypted 污染公共 API） */
export function isProviderApiKeyEncrypted(
  value: string | null | undefined,
): boolean {
  return isEncrypted(value);
}
