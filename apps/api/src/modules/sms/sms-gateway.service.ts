import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  randomInt,
} from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit';
import type { SmsOptionsDto, SaveSmsSettingsDto } from './dto/sms-settings.dto';
import { smsRequest, spug, deliver } from './gateway';

type Stored = { options: SmsOptionsDto; sealed: string };

@Injectable()
export class SmsGatewayService {
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}
  async enabled(manager = this.db.manager) {
    const row = await this.read(manager);
    return row?.options.enabled ?? !!this.environment();
  }
  async requireEnabled(manager = this.db.manager) {
    if (!(await this.enabled(manager)))
      throw new ServiceUnavailableException('短信服务未启用');
  }
  async send(phone: string, code: string) {
    const { options, secret } = this.resolve(await this.read(this.db.manager));
    if (!options.enabled)
      throw new ServiceUnavailableException('短信服务未启用');
    await deliver(options, secret, phone, code);
  }
  async settings(id: string) {
    await this.admin(this.db.manager, id);
    const row = await this.read(this.db.manager);
    const env = !!this.environment();
    return {
      ...(row?.options ?? { ...spug, enabled: env }),
      hasSecret: row ? !!row.sealed : env,
      fromEnvironment: !row && env,
    };
  }

  /** 在管理员交接和并发编辑时锁定归属及配置，变更与审计一起提交。 */
  async save(actorId: string, dto: SaveSmsSettingsDto) {
    return this.db.transaction(async (manager) => {
      await this.admin(manager, actorId, true);
      const row = await this.read(manager, true);
      const { secret: input, ...custom } = dto;
      const options =
        dto.provider === 'spug' ? { ...spug, enabled: dto.enabled } : custom;
      const previous = row?.options ?? spug;
      const unchanged =
        previous.provider === options.provider &&
        previous.url === options.url &&
        previous.header === options.header;
      const secret = input || (unchanged ? this.resolve(row).secret : '');
      const { needsSecret } = smsRequest(
        options,
        secret,
        '13800000000',
        '123456',
      );
      const sealed = needsSecret ? this.seal(secret, options) : '';
      await manager.query('UPDATE platform_defaults SET sms=$1', [
        { options, sealed },
      ]);
      await manager.query('DELETE FROM sms_challenges');
      await this.audit.record(
        {
          actorId,
          scope: 'platform',
          action: 'sms.configure',
          details: {
            provider: options.provider,
            enabled: options.enabled,
            credentialChanged: !!input,
          },
        },
        manager,
      );
      return { success: true };
    });
  }

  /** 测试只发随机数字，不创建可用于认证的记录。 */
  async test(actorId: string, phone: string) {
    await this.admin(this.db.manager, actorId);
    const { options, secret } = this.resolve(await this.read(this.db.manager));
    await this.audit.record({
      actorId,
      scope: 'platform',
      action: 'sms.test.request',
    });
    await deliver(options, secret, phone, String(randomInt(100000, 1000000)));
    return { success: true };
  }
  private async admin(manager: EntityManager, id: string, lock = false) {
    const [admin] = await manager.query<unknown[]>(
      'SELECT 1 FROM system_admin WHERE "userId"=$1' +
        (lock ? ' FOR SHARE' : ''),
      [id],
    );
    if (!admin) throw new ForbiddenException('仅系统管理员可以配置短信服务');
  }
  private async read(manager: EntityManager, lock = false) {
    const [row] = await manager.query<{ sms: Stored | null }[]>(
      'SELECT sms FROM platform_defaults' + (lock ? ' FOR UPDATE' : ''),
    );
    return row.sms;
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
  private binding(o: SmsOptionsDto) {
    return Buffer.from(JSON.stringify([o.provider, o.url, o.header]));
  }
  private seal(secret: string, o: SmsOptionsDto) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    cipher.setAAD(this.binding(o));
    return Buffer.concat([
      iv,
      cipher.update(secret),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64');
  }
  /** 加密密钥发生变动时允许重新填写，绝不自动回退到另一通道。 */
  private resolve(row: Stored | null) {
    if (!row)
      return {
        options: { ...spug, enabled: !!this.environment() },
        secret: this.environment(),
      };
    const { options, sealed } = row;
    if (!sealed) return { options, secret: '' };
    try {
      const bytes = Buffer.from(sealed, 'base64');
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key(),
        bytes.subarray(0, 12),
      );
      decipher.setAAD(this.binding(options));
      decipher.setAuthTag(bytes.subarray(-16));
      const secret = Buffer.concat([
        decipher.update(bytes.subarray(12, -16)),
        decipher.final(),
      ]).toString();
      return { options, secret };
    } catch {
      throw new BadRequestException('短信凭证不可用，请联系系统管理员重新配置');
    }
  }
}
