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
import { ImportModel } from '../entities/import-model.entity';
import type {
  ModelOptionsDto,
  ModelCatalogRequestDto,
  SaveImportModelDto,
} from '../dto/import-model.dto';
import { ask, endpoint, customBody, fetchCatalog } from '../smart/provider';
import { z } from 'zod';

@Injectable()
export class ImportModelService {
  constructor(
    private db: DataSource,
    private config: ConfigService,
    private audit: AuditService,
  ) {}
  /** 列表仅返回密钥是否存在，密文不进入响应。 */
  async read(manager = this.db.manager) {
    const rows = await manager.getRepository(ImportModel).find({
      select: {
        id: true,
        options: true,
        isDefault: true,
        enabled: true,
        sealed: true,
      },
      order: { isDefault: 'DESC', id: 'ASC' },
    });
    return {
      enabled: rows.some((r) => r.enabled),
      models: rows.map((row) => ({
        ...row.options,
        id: row.id,
        isDefault: row.isDefault,
        hasKey: !!row.sealed,
      })),
    };
  }
  async active() {
    const row = await this.db.getRepository(ImportModel).findOne({
      where: { isDefault: true, enabled: true },
      select: { options: true, sealed: true },
    });
    if (row) return { ...row.options, apiKey: this.open(row) };
  }
  /** 新增首个模型时默认选中，是否向模型发送数据由独立总开关决定。 */
  save(input: SaveImportModelDto, actorId: string) {
    return this.change(actorId, 'save', async (manager, current) => {
      const { apiKey, clearKey, id, ...options } = input;
      const row = id ? await this.load(id, manager) : null;
      this.validate(input, row);
      const sealed = clearKey
        ? null
        : apiKey
          ? this.seal(apiKey, options)
          : (row?.sealed ?? null);
      const saved = await manager.getRepository(ImportModel).save({
        id: row?.id,
        options,
        sealed,
        isDefault: row?.isDefault ?? !current,
        enabled: row?.enabled ?? false,
      });
      return {
        id: saved.id,
        format: options.format,
        keyChanged: !!apiKey || !!clearKey,
      };
    });
  }
  toggle(enabled: boolean, actorId: string) {
    return this.change(actorId, 'toggle', async (manager, current) => {
      if (!current) throw new BadRequestException('请先添加模型配置');
      await manager.update(ImportModel, current.id, { enabled });
      return { id: current.id, enabled };
    });
  }
  /** 先释放唯一默认标记，再把开关状态转交新默认项，事务外不会看到中间状态。 */
  select(id: number, actorId: string) {
    return this.change(actorId, 'select', async (manager, current) => {
      await this.load(id, manager);
      if (current)
        await manager.update(ImportModel, current.id, {
          isDefault: false,
          enabled: false,
        });
      await manager.update(ImportModel, id, {
        isDefault: true,
        enabled: current?.enabled ?? false,
      });
      return { id };
    });
  }
  /** 删除默认项时关闭总开关，避免自动把导入内容发送给另一家服务商。 */
  remove(id: number, actorId: string) {
    return this.change(actorId, 'remove', async (manager, current) => {
      const result = await manager.delete(ImportModel, id);
      if (!result.affected) throw new NotFoundException('模型配置已删除');
      if (current?.id === id) {
        const [next] = await manager.find(ImportModel, {
          order: { id: 'ASC' },
          take: 1,
        });
        if (next)
          await manager.update(ImportModel, next.id, { isDefault: true });
      }
      return { id };
    });
  }
  /** 编辑时复用本条配置的密钥，禁止跨厂商和协议复用。 */
  async catalog(input: ModelCatalogRequestDto) {
    let key = input.apiKey;
    if (!key && input.id) {
      const row = await this.load(input.id);
      const format =
        input.url === 'https://api.openai.com/v1/responses'
          ? 'responses'
          : 'chat';
      if (row.options.url !== input.url || row.options.format !== format)
        throw new BadRequestException('请重新填写该厂商的 API Key');
      key = this.open(row);
    }
    if (!key) throw new BadRequestException('请填写 API Key');
    return { models: await fetchCatalog(input.url, key) };
  }
  /** 仅发送固定探测文本，失败不回显上游错误或密钥。 */
  async probe(input: SaveImportModelDto) {
    const row = input.id ? await this.load(input.id) : null;
    this.validate(input, row);
    try {
      const apiKey = input.clearKey
        ? ''
        : input.apiKey || (row ? this.open(row) : '');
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
  /** 所有配置操作串行更新同一组模型，审计和列表快照共用事务。 */
  private change(
    actorId: string,
    operation: string,
    write: (
      manager: EntityManager,
      current: ImportModel | null,
    ) => Promise<{ id: number }>,
  ) {
    return this.db.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(1788800001)');
      const current = await manager.findOneBy(ImportModel, { isDefault: true });
      const details = await write(manager, current);
      await this.audit.record(
        {
          actorId,
          action: 'import.model.update',
          targetType: 'import_model_settings',
          details: { operation, ...details },
        },
        manager,
      );
      return this.read(manager);
    });
  }
  private async load(id: number, manager = this.db.manager) {
    const row = await manager.getRepository(ImportModel).findOne({
      where: { id },
      select: {
        id: true,
        options: true,
        sealed: true,
        isDefault: true,
        enabled: true,
      },
    });
    if (!row) throw new NotFoundException('模型配置已删除');
    return row;
  }
  private validate(o: SaveImportModelDto, row: ImportModel | null) {
    endpoint(o);
    if (o.format === 'custom') customBody(o, 'test');
    else if (o.keyHeader || o.requestTemplate || o.responsePath)
      throw new BadRequestException('只有自定义 JSON 协议支持模板参数');
    if (o.maxOutputTokens + 1024 > o.contextWindow)
      throw new BadRequestException('请为输入至少预留 1024 tokens');
    if (o.clearKey && o.apiKey)
      throw new BadRequestException('不能同时清除与更新密钥');
    if (
      row?.sealed &&
      !o.clearKey &&
      !o.apiKey &&
      this.binding(row.options) !== this.binding(o)
    )
      throw new BadRequestException('更换接口或协议时请重新输入或清除密钥');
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
  private open(row: ImportModel) {
    if (!row.sealed) return '';
    const data = Buffer.from(row.sealed, 'base64');
    const cipher = createDecipheriv(
      'aes-256-gcm',
      this.key(),
      data.subarray(0, 12),
    );
    cipher.setAAD(Buffer.from(this.binding(row.options)));
    cipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([
      cipher.update(data.subarray(12, -16)),
      cipher.final(),
    ]).toString();
  }
}
