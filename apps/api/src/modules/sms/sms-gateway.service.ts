import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  randomUUID,
  randomInt,
} from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit';
import type {
  SmsOptionsDto,
  SaveSmsSettingsDto,
  SelectSmsChannelDto,
  TestSmsDto,
} from './dto/sms-settings.dto';
import { smsRequest, spug, deliver } from './gateway';

type StoredOptions = SmsOptionsDto & { provider?: string };
type Legacy = { options: StoredOptions & { enabled: boolean }; sealed: string };
type Channel = {
  id: string;
  name: string;
  options: StoredOptions;
  sealed: string;
  fromEnvironment?: boolean;
};
type Settings = {
  enabled: boolean;
  currentId: string;
  channels: Channel[];
  revision: number;
};

@Injectable()
export class SmsGatewayService {
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}
  async enabled(manager = this.db.manager) {
    return (await this.read(manager)).enabled;
  }
  async requireEnabled(manager = this.db.manager) {
    if (!(await this.enabled(manager)))
      throw new ServiceUnavailableException('短信服务未启用');
  }
  async send(phone: string, code: string) {
    const state = await this.read(this.db.manager);
    if (!state.enabled) throw new ServiceUnavailableException('短信服务未启用');
    const channel = this.channel(state, state.currentId);
    await deliver(channel.options, this.secret(channel), phone, code);
  }
  async settings(id: string) {
    await this.admin(this.db.manager, id);
    const { channels, ...state } = await this.read(this.db.manager);
    return {
      ...state,

      channels: channels.map(
        ({
          id,
          name,
          options: { provider: _legacy, ...options },
          sealed,
          fromEnvironment,
        }) => ({
          id,
          name,
          ...options,
          hasSecret: fromEnvironment ? !!this.environment() : !!sealed,
          fromEnvironment: !!fromEnvironment,
        }),
      ),
    };
  }
  async revealCredential(actorId: string, channelId: string, revision: number) {
    return this.db.transaction(async (manager) => {
      const state = await this.forUpdate(manager, actorId, revision);
      const channel = this.channel(state, channelId);
      const credential = this.secret(channel);
      if (!credential) throw new BadRequestException('尚未配置短信凭证');
      await this.audit.record(
        {
          actorId,
          scope: 'platform',
          action: 'sms.credential.view',
          details: { channelId },
        },
        manager,
      );
      return { credential };
    });
  }
  /** 只从正在编辑的通道复用凭证，新建通道即使地址相同也必须独立配置。 */
  async save(actorId: string, dto: SaveSmsSettingsDto) {
    return this.db.transaction(async (manager) => {
      const { channelId, revision, secret: input, name, ...options } = dto;
      const state = await this.forUpdate(manager, actorId, revision);
      const old = channelId ? this.channel(state, channelId) : undefined;
      if (
        state.channels.some((c) => c.id !== channelId && c.name === name.trim())
      )
        throw new BadRequestException('通道名称已存在');
      const id = old?.id ?? randomUUID();
      const unchanged =
        old &&
        old.options.url === options.url &&
        old.options.header === options.header;
      const secret = input || (unchanged ? this.secret(old) : '');
      const { needsSecret } = smsRequest(
        options,
        secret,
        '13800000000',
        '123456',
      );
      const channel = {
        id,
        name: name.trim(),
        options,
        sealed: needsSecret ? this.seal(secret, options, id) : '',
      };
      if (old) state.channels[state.channels.indexOf(old)] = channel;
      else state.channels.push(channel);
      if (!state.currentId) state.currentId = id;
      return this.persist(
        manager,
        actorId,
        state,
        id,
        state.currentId === id,
        'sms.configure',
        !!input,
      );
    });
  }
  async select(actorId: string, dto: SelectSmsChannelDto) {
    return this.db.transaction(async (manager) => {
      const state = await this.forUpdate(manager, actorId, dto.revision);
      const channel = this.channel(state, dto.channelId);
      if (dto.enabled)
        smsRequest(
          channel.options,
          this.secret(channel),
          '13800000000',
          '123456',
        );
      const changed =
        state.currentId !== channel.id || state.enabled !== dto.enabled;
      state.currentId = channel.id;
      state.enabled = dto.enabled;
      return this.persist(
        manager,
        actorId,
        state,
        channel.id,
        changed,
        'sms.select',
        false,
      );
    });
  }
  private async forUpdate(
    manager: EntityManager,
    actorId: string,
    revision: number,
  ) {
    await this.admin(manager, actorId, true);
    const state = await this.read(manager, true);
    this.checkRevision(state, revision);
    return state;
  }
  private checkRevision(state: Settings, revision: number) {
    if (state.revision !== revision)
      throw new ConflictException('短信设置已变更，请刷新后重试');
  }
  private async persist(
    manager: EntityManager,
    actorId: string,
    state: Settings,
    channelId: string,
    invalidate: boolean,
    action: string,
    credentialChanged: boolean,
  ) {
    // 旧凭证的附加认证数据包含历史类型。写入时重新绑定到通道，移除旧字段。
    for (const channel of state.channels) {
      if (channel.options.provider === undefined) continue;
      const { provider: _legacy, ...options } = channel.options;
      if (channel.sealed)
        channel.sealed = this.seal(this.secret(channel), options, channel.id);
      channel.options = options;
    }
    state.revision++;
    await manager.query('UPDATE platform_defaults SET sms=$1', [state]);
    if (invalidate) await manager.query('DELETE FROM sms_challenges');
    await this.audit.record(
      {
        actorId,
        scope: 'platform',
        action,
        details: {
          channelId,
          enabled: state.enabled,
          credentialChanged,
        },
      },
      manager,
    );
    return { success: true };
  }
  async test(actorId: string, dto: TestSmsDto) {
    await this.admin(this.db.manager, actorId);
    const state = await this.read(this.db.manager);
    this.checkRevision(state, dto.revision);
    const channel = this.channel(state, dto.channelId);
    const secret = this.secret(channel);
    await this.audit.record({
      actorId,
      scope: 'platform',
      action: 'sms.test.request',
      details: { channelId: channel.id },
    });
    await deliver(
      channel.options,
      secret,
      dto.phone,
      String(randomInt(100000, 1000000)),
    );
    return { success: true };
  }
  private channel(state: Settings, id: string) {
    const channel = state.channels.find((c) => c.id === id);
    if (!channel) throw new BadRequestException('未找到短信通道');
    return channel;
  }
  private async admin(manager: EntityManager, id: string, lock = false) {
    const [admin] = await manager.query<unknown[]>(
      'SELECT 1 FROM system_admin WHERE "userId"=$1' +
        (lock ? ' FOR SHARE' : ''),
      [id],
    );
    if (!admin) throw new ForbiddenException('仅系统管理员可以配置短信服务');
  }
  /** 旧配置投影为首条通道，首次写入时原子升级。环境配置只保留引用。 */
  private async read(manager: EntityManager, lock = false): Promise<Settings> {
    const [{ sms }] = await manager.query<{ sms: Legacy | Settings | null }[]>(
      'SELECT sms FROM platform_defaults' + (lock ? ' FOR UPDATE' : ''),
    );
    if (sms && 'channels' in sms) return sms;
    if (!sms && !this.environment())
      return { channels: [], enabled: false, currentId: '', revision: 0 };
    const { enabled, ...options } = sms?.options ?? { ...spug, enabled: true };
    const id = 'initial';
    return {
      revision: 0,
      currentId: id,
      enabled,
      channels: [
        {
          id,
          name: '默认通道',
          options,
          sealed: sms?.sealed ?? '',
          fromEnvironment: !sms,
        },
      ],
    };
  }
  private environment() {
    return this.config.get<string>('app.smsTemplateCode') ?? '';
  }
  private key() {
    return Buffer.from(
      hkdfSync(
        'sha256',
        this.config.getOrThrow<string>('app.jwtSecret'),
        'rental-hub',
        'sms-v1',
        32,
      ),
    );
  }
  private binding(o: StoredOptions, id: string) {
    if (o.provider === undefined)
      return Buffer.from(JSON.stringify([id, o.url, o.header]));
    const fields = [o.provider, o.url, o.header];
    // 首条旧通道保留历史密文的绑定格式。
    if (id !== 'initial') fields.push(id);
    return Buffer.from(JSON.stringify(fields));
  }
  private seal(secret: string, o: SmsOptionsDto, id: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(this.binding(o, id));
    return Buffer.concat([
      iv,
      cipher.update(secret),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64');
  }
  /** 加密密钥发生变动时允许重新填写，绝不自动回退到另一通道。 */
  private secret(row: Channel) {
    if (row.fromEnvironment) return this.environment();
    const { options, sealed } = row;
    if (!sealed) return '';
    try {
      const bytes = Buffer.from(sealed, 'base64');
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key(),
        bytes.subarray(0, 12),
      );
      decipher.setAAD(this.binding(options, row.id));
      decipher.setAuthTag(bytes.subarray(-16));
      const secret = Buffer.concat([
        decipher.update(bytes.subarray(12, -16)),
        decipher.final(),
      ]).toString();
      return secret;
    } catch {
      throw new BadRequestException('短信凭证不可用，请联系系统管理员重新配置');
    }
  }
}
