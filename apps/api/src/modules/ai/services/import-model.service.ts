import {
  BadRequestException,
  NotFoundException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { AuditService } from '../../audit';
import {
  AiModel,
  AiServiceProfile,
  AssistantPolicy,
  ImportPolicy,
  type Connection,
} from '../entities/ai.entity';
import type {
  ModelOptionsDto,
  SaveAiServiceDto,
  SaveAiModelDto,
  AiImportPolicyDto,
  ModelCatalogRequestDto,
  SaveImportModelDto,
} from '../dto/import-model.dto';
import {
  ask,
  endpoint,
  customBody,
  fetchCatalog,
  supportsCatalog,
} from './provider';
import { z } from 'zod';

@Injectable()
export class ImportModelService {
  constructor(
    private db: DataSource,
    private config: ConfigService,
    private audit: AuditService,
  ) {}
  private async policyRow(
    manager: EntityManager,
    feature: 'import' | 'assistant' = 'import',
  ): Promise<ImportPolicy> {
    return (
      (await manager.findOneBy(
        feature === 'assistant' ? AssistantPolicy : ImportPolicy,
        { id: 1 },
      )) ?? {
        id: 1,
        modelId: null,
        enabled: false,
        timeoutSeconds: 30,
        maxCalls: feature === 'assistant' ? 3 : 1,
      }
    );
  }
  /** 列表只返回密钥状态。在同一个快照内关联服务、模型和使用策略。 */
  async read(manager?: EntityManager) {
    if (!manager)
      return this.db.transaction('REPEATABLE READ', (m) => this.snapshot(m));
    return this.snapshot(manager);
  }
  private async snapshot(manager: EntityManager) {
    const { enabled, modelId, timeoutSeconds, maxCalls } =
      await this.policyRow(manager);
    const assistant = await this.policyRow(manager, 'assistant');
    const services = await manager.find(AiServiceProfile, {
      order: { id: 'ASC' },
      select: { id: true, name: true, connection: true, sealed: true },
    });
    const rows = await manager.find(AiModel, {
      order: { isDefault: 'DESC', id: 'ASC' },
    });
    const byId = new Map(services.map((s) => [s.id, s]));
    return {
      enabled,
      assistant: {
        enabled: assistant.enabled,
        modelId: assistant.modelId ?? undefined,
        timeoutSeconds: assistant.timeoutSeconds,
        maxCalls: assistant.maxCalls,
      },
      policy: {
        enabled,
        modelId: modelId ?? undefined,
        timeoutSeconds,
        maxCalls,
      },
      services: services.map((s) => ({
        ...s.connection,
        id: s.id,
        name: s.name,
        hasKey: !!s.sealed,
        supportsCatalog: supportsCatalog(s.connection.url, s.connection.format),
      })),
      models: rows.map((row) => {
        const service = byId.get(row.serviceId)!;
        return {
          ...service.connection,
          ...row.options,
          timeoutSeconds,
          maxCalls,
          id: row.id,
          serviceId: row.serviceId,
          isDefault: row.isDefault,
          hasKey: !!service.sealed,
        };
      }),
    };
  }
  /** 指定模型优先，没有指定时才跟随默认。事务在网络调用前结束。 */
  async active(feature: 'import' | 'assistant' = 'import') {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const p = await this.policyRow(m, feature);
      if (!p.enabled) return;
      const row = await m.findOneBy(
        AiModel,
        p.modelId ? { id: p.modelId } : { isDefault: true },
      );
      if (!row) return;
      const service = await this.loadService(row.serviceId, m);
      return {
        ...service.connection,
        ...row.options,
        timeoutSeconds: p.timeoutSeconds,
        maxCalls: p.maxCalls,
        apiKey: this.open(service),
      };
    });
  }
  saveService(input: SaveAiServiceDto, actor: string) {
    return this.change(actor, 'service.save', async (m) => {
      const saved = await this.writeService(m, input);
      return { id: saved.id, keyChanged: !!input.apiKey || !!input.clearKey };
    });
  }
  private connectionOptions(
    connection: Connection,
    model = 'example',
  ): ModelOptionsDto {
    return {
      ...connection,
      model,
      contextWindow: 32768,
      maxOutputTokens: 4096,
      timeoutSeconds: 30,
      maxCalls: 1,
    };
  }
  private async writeService(m: EntityManager, input: SaveAiServiceDto) {
    const row = input.id ? await this.loadService(input.id, m) : undefined;
    const { url, format, keyHeader, requestTemplate, responsePath } = input;
    const connection = {
      url,
      format,
      keyHeader,
      requestTemplate,
      responsePath,
    };
    const bindingModel = row?.bindingModel ?? 'example';
    const opts = this.connectionOptions(connection, bindingModel);
    this.validate(opts);
    if (input.clearKey && input.apiKey)
      throw new BadRequestException('不能同时清除与更新密钥');
    if (row?.sealed && !input.clearKey && !input.apiKey)
      this.checkConnection(row, opts);
    if (row) {
      for (const model of await m.findBy(AiModel, { serviceId: row.id }))
        this.validate({ ...opts, ...model.options });
    }
    return m.save(AiServiceProfile, {
      id: row?.id,
      name: input.name.trim(),
      connection,
      bindingModel,
      sealed: input.clearKey
        ? null
        : input.apiKey
          ? this.seal(input.apiKey, opts)
          : (row?.sealed ?? null),
    });
  }
  removeService(id: number, actor: string) {
    return this.change(actor, 'service.remove', async (m) => {
      await this.loadService(id, m);
      if (await m.existsBy(AiModel, { serviceId: id }))
        throw new BadRequestException('请先移除该服务下的模型');
      await m.delete(AiServiceProfile, id);
      return { id };
    });
  }
  saveModel(input: SaveAiModelDto, actor: string) {
    return this.change(actor, 'model.save', (m, current) =>
      this.writeModel(m, current, input),
    );
  }
  private async writeModel(
    m: EntityManager,
    current: AiModel | null,
    input: SaveAiModelDto,
    initial?: ModelOptionsDto,
  ) {
    const { id, serviceId, name, model, contextWindow, maxOutputTokens } =
      input;
    const service = await this.loadService(serviceId, m);
    const row = id ? await this.load(id, m) : null;
    if (row && row.serviceId !== serviceId)
      throw new BadRequestException('已有模型不能更换所属服务');
    const options = { name, model, contextWindow, maxOutputTokens };
    this.validate({
      ...this.connectionOptions(service.connection),
      ...options,
    });
    const saved = await m.save(AiModel, {
      id: row?.id,
      serviceId,
      options,
      isDefault: row?.isDefault ?? !current,
    });
    if (!current && !(await m.existsBy(ImportPolicy, { id: 1 }))) {
      await m.insert(ImportPolicy, {
        id: 1,
        enabled: false,
        modelId: null,
        timeoutSeconds: initial?.timeoutSeconds ?? 30,
        maxCalls: initial?.maxCalls ?? 1,
      });
    }
    return { id: saved.id, serviceId };
  }
  /** 兼容旧客户端一次提交一个独立服务和模型，不能借此覆盖共享服务。 */
  save(input: SaveImportModelDto, actor: string) {
    return this.change(actor, 'save', async (m, current) => {
      const existing = input.id ? await this.load(input.id, m) : null;
      if (
        existing &&
        (await m.countBy(AiModel, { serviceId: existing.serviceId })) > 1
      )
        throw new BadRequestException('请在模型服务中编辑共享配置');
      const service = await this.writeService(m, {
        ...input,
        id: existing?.serviceId,
        name: input.name?.trim() || input.model,
      });
      const result = await this.writeModel(
        m,
        current,
        { ...input, serviceId: service.id },
        input,
      );
      return {
        ...result,
        format: input.format,
        keyChanged: !!input.apiKey || !!input.clearKey,
      };
    });
  }
  policy(
    input: AiImportPolicyDto,
    actor: string,
    feature: 'import' | 'assistant' = 'import',
  ) {
    return this.change(
      actor,
      feature === 'assistant' ? 'assistant.policy' : 'policy',
      async (m, current) => {
        if (input.modelId) await this.load(input.modelId, m);
        if (input.enabled && !current)
          throw new BadRequestException('请先添加模型配置');
        const data = {
          id: 1,
          enabled: input.enabled,
          modelId: input.modelId ?? null,
          timeoutSeconds: input.timeoutSeconds,
          maxCalls: input.maxCalls,
        };
        await m.save(
          feature === 'assistant' ? AssistantPolicy : ImportPolicy,
          data,
        );
        return data;
      },
    );
  }
  toggle(enabled: boolean, actor: string) {
    return this.change(actor, 'toggle', async (m, current) => {
      if (!current) throw new BadRequestException('请先添加模型配置');
      const policy = await this.policyRow(m);
      await m.save(ImportPolicy, { ...policy, enabled });
      return { id: policy.modelId ?? current.id, enabled };
    });
  }
  select(id: number, actor: string) {
    return this.change(actor, 'select', async (m, current) => {
      await this.load(id, m);
      if (current) await m.update(AiModel, current.id, { isDefault: false });
      await m.update(AiModel, id, { isDefault: true });
      return { id };
    });
  }
  remove(id: number, actor: string) {
    return this.change(actor, 'remove', async (m, current) => {
      await this.load(id, m);
      const policy = await this.policyRow(m);
      if ((policy.modelId ?? current?.id) === id)
        await m.update(ImportPolicy, 1, { enabled: false, modelId: null });
      const assistant = await this.policyRow(m, 'assistant');
      if ((assistant.modelId ?? current?.id) === id)
        await m.update(AssistantPolicy, 1, { enabled: false, modelId: null });
      await m.delete(AiModel, id);
      if (current?.id === id) {
        const [next] = await m.find(AiModel, { order: { id: 'ASC' }, take: 1 });
        if (next) await m.update(AiModel, next.id, { isDefault: true });
      }
      return { id };
    });
  }
  async catalog(input: ModelCatalogRequestDto) {
    let key = input.apiKey;
    if (!key && (input.id || input.serviceId)) {
      const service = await this.loadService(
        input.serviceId ?? (await this.load(input.id!)).serviceId,
      );
      if (
        service.connection.url !== input.url ||
        !supportsCatalog(input.url, service.connection.format)
      )
        throw new BadRequestException('请核对厂商接口和协议');
      key = this.open(service);
    }
    if (!key) throw new BadRequestException('请填写 API Key');
    return { models: await fetchCatalog(input.url, key) };
  }
  async probeModel(input: SaveAiModelDto) {
    const service = await this.loadService(input.serviceId);
    const options = {
      ...this.connectionOptions(service.connection),
      model: input.model,
      contextWindow: input.contextWindow,
      maxOutputTokens: input.maxOutputTokens,
    };
    this.validate(options);
    return this.test(options, this.open(service));
  }
  async probe(input: SaveImportModelDto) {
    this.validate(input);
    if (input.clearKey && input.apiKey)
      throw new BadRequestException('不能同时清除与更新密钥');
    let key = input.apiKey ?? '';
    if (input.id && !input.clearKey && !key) {
      const service = await this.loadService(
        (await this.load(input.id)).serviceId,
      );
      this.checkConnection(service, input);
      key = this.open(service);
    }
    return this.test(input, key);
  }
  private async test(input: ModelOptionsDto, apiKey: string) {
    try {
      const result = await ask(
        { ...input, apiKey },
        'Return exactly this JSON object: {"ok":true}',
      );
      z.object({ ok: z.literal(true) }).parse(result);
      return { success: true };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException(
        '连接测试失败，请检查密钥配置、响应格式和 JSON 输出',
      );
    }
  }
  private change(
    actorId: string,
    operation: string,
    write: (
      m: EntityManager,
      current: AiModel | null,
    ) => Promise<{ id: number }>,
  ) {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(1788800001)');
      const current = await m.findOneBy(AiModel, { isDefault: true });
      const details = await write(m, current);
      await this.audit.record(
        {
          actorId,
          action: 'import.model.update',
          targetType: 'import_model_settings',
          details: { operation, ...details },
        },
        m,
      );
      return this.read(m);
    });
  }
  private async load(id: number, m = this.db.manager) {
    const row = await m.findOneBy(AiModel, { id });
    if (!row) throw new NotFoundException('模型配置已删除');
    return row;
  }
  private async loadService(id: number, m = this.db.manager) {
    const row = await m.findOne(AiServiceProfile, {
      where: { id },
      select: {
        id: true,
        name: true,
        sealed: true,
        connection: true,
        bindingModel: true,
      },
    });
    if (!row) throw new NotFoundException('模型服务已删除');
    return row;
  }
  private checkConnection(service: AiServiceProfile, input: ModelOptionsDto) {
    const c = service.connection;
    if (
      c.format !== input.format ||
      c.url !== input.url ||
      c.keyHeader?.toLowerCase() !== input.keyHeader?.toLowerCase()
    )
      throw new BadRequestException('更换接口或协议时请重新输入或清除密钥');
  }
  private validate(o: ModelOptionsDto) {
    endpoint(o);
    if (
      o.url.includes('{model}') &&
      new URL(o.url).pathname.indexOf('{model}') === -1 &&
      !new URL(o.url).pathname.includes('%7Bmodel%7D')
    )
      throw new BadRequestException('模型占位符只能用于路径');
    if (o.format === 'custom') customBody(o, 'test');
    else if (o.keyHeader || o.requestTemplate || o.responsePath)
      throw new BadRequestException('只有自定义 JSON 协议支持模板参数');
    if (o.maxOutputTokens + 1024 > o.contextWindow)
      throw new BadRequestException('请为输入至少预留 1024 tokens');
  }
  private binding(o: ModelOptionsDto) {
    return (
      o.format +
      ' ' +
      endpoint(o).url.href +
      (o.format === 'custom' ? ' ' + o.keyHeader?.toLowerCase() : '')
    );
  }
  private key() {
    return Buffer.from(
      hkdfSync(
        'sha256',
        process.env.IMPORT_LLM_SECRET ||
          this.config.getOrThrow<string>('app.jwtSecret'),
        'rental-hub',
        'import-model-v1',
        32,
      ),
    );
  }
  private seal(value: string, o: ModelOptionsDto) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(Buffer.from(this.binding(o)));
    return Buffer.concat([
      iv,
      cipher.update(value),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64');
  }
  private open(row: AiServiceProfile) {
    if (!row.sealed) return '';
    const data = Buffer.from(row.sealed, 'base64');
    const cipher = createDecipheriv(
      'aes-256-gcm',
      this.key(),
      data.subarray(0, 12),
    );
    cipher.setAAD(
      Buffer.from(
        this.binding(this.connectionOptions(row.connection, row.bindingModel)),
      ),
    );
    cipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([
      cipher.update(data.subarray(12, -16)),
      cipher.final(),
    ]).toString();
  }
}
