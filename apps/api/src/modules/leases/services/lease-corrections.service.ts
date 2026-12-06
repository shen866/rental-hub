import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { ContractChargeCorrectionsService } from '../../bills';
import {
  EFFECTIVE_LEASE_STATUSES,
  LeaseStatus,
  Lease,
} from '../entities/lease.entity';
import { LeaseAmendment } from '../entities/lease-amendment.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import {
  ConfirmLeaseCorrectionDto,
  CorrectableTermsDto,
  LeaseCorrectionVersionDto,
  PreviewLeaseCorrectionDto,
} from '../dto/lease-correction.dto';
import { replaceLeaseFees } from './leases.service';
import { FeeType } from '../entities/fee-type.entity';
import { isNetworkFee } from '../entities/network-fee';

const hash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** 去掉实体元数据并稳定费用顺序，使同一组条款可用于版本校验和请求重放。 */
function termsOf(
  input: Omit<CorrectableTermsDto, 'note'> & { note?: string | null },
): CorrectableTermsDto {
  return {
    rentAmount: input.rentAmount,
    waterUnitPrice: input.waterUnitPrice,
    powerUnitPrice: input.powerUnitPrice,
    fees: input.fees
      .map(({ name, amount }) => ({ name: name.trim(), amount }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    note: input.note?.trim() ?? '',
  };
}

@Injectable()
export class LeaseCorrectionsService {
  constructor(
    private readonly db: DataSource,
    private readonly charges: ContractChargeCorrectionsService,
  ) {}

  /** 只读加载原约及后续续约版本，返回一致的字段和修订标识。 */
  async versions(id: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const lease = await this.loadLease(manager, id);
      return this.readVersions(manager, lease);
    });
  }

  preview(id: string, input: PreviewLeaseCorrectionDto, canAdjust: boolean) {
    return this.db.transaction(async (manager) => {
      const lease = await this.lockLease(manager, id);
      const { preview } = await this.prepare(manager, lease, input, canAdjust);
      return preview;
    });
  }

  /** 同一租约串行处理收款、出账和更正。先处理重放，再核对实时预览并一次提交。 */
  confirm(
    id: string,
    input: ConfirmLeaseCorrectionDto,
    operatorId: string,
    canAdjust: boolean,
  ) {
    return this.db.transaction(async (manager) => {
      const locked = await this.lockLease(manager, id, true);
      const history = manager.getRepository(LeaseAmendment);
      const requestHash = hash([
        id,
        operatorId,
        input.versionId,
        input.previewToken,
        input.revision,
        input.reason.trim(),
        termsOf(input),
      ]);
      const prior = await history.findOneBy({ id: input.requestId });
      if (prior) {
        if (prior.correction?.requestHash !== requestHash)
          throw new ConflictException('同一请求编号已用于其他更正');
        return { id: prior.id };
      }
      this.assertEditable(locked);
      const { before, after, plan, preview } = await this.prepare(
        manager,
        locked,
        input,
        canAdjust,
      );
      if (preview.token !== input.previewToken)
        throw new ConflictException('条款或账务已变化，请重新查看影响');
      if ((locked.termsVersionId ?? id) === input.versionId) {
        await manager.getRepository(Lease).update(id, {
          rentAmount: after.rentAmount,
          waterUnitPrice: after.waterUnitPrice,
          powerUnitPrice: after.powerUnitPrice,
          note: after.note || null,
        });
        if (hash(before.fees) !== hash(after.fees))
          await replaceLeaseFees(manager, id, after.fees);
      }
      const reason = input.reason.trim();
      await history.save({
        id: input.requestId,
        leaseId: id,
        before: { ...before },
        after: { ...after },
        operatorId,
        correction: {
          versionId: input.versionId,
          reason,
          requestHash,
          statementId: preview.lines.length ? input.requestId : undefined,
        },
      });
      if (plan)
        await this.charges.apply(manager, locked, plan, {
          id: input.requestId,
          userId: operatorId,
          reason,
        });
      return { id: input.requestId };
    });
  }

  /** 每次续约形成一个条款版本。历史版本的更正只影响该版本已生成的明细。 */
  private async readVersions(
    manager: EntityManager,
    lease: Lease,
  ): Promise<LeaseCorrectionVersionDto[]> {
    const history = await manager.getRepository(LeaseAmendment).find({
      where: { leaseId: lease.id },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const renewals = history.filter((row) => !row.correction);
    return [lease.id, ...renewals.map((row) => row.id)]
      .map((versionId, index) => {
        const next = renewals[index];
        const correction = history
          .filter((row) => row.correction?.versionId === versionId)
          .at(-1);
        const previous = next && (correction?.after ?? next.before);
        const terms = termsOf(
          previous ? (previous as unknown as CorrectableTermsDto) : lease,
        );
        return {
          ...terms,
          versionId,
          title: index ? `第 ${index} 次续约` : '原始签约',
          revision: hash([
            lease.termsVersionId,
            versionId,
            terms,
            correction?.id,
          ]),
        };
      })
      .reverse();
  }

  /** 金额、实收及账单版本都参与确认凭据，预览和提交共用同一套计算。 */
  private async prepare(
    manager: EntityManager,
    lease: Lease,
    input: PreviewLeaseCorrectionDto,
    canAdjust: boolean,
  ) {
    const version = (await this.readVersions(manager, lease)).find(
      (v) => v.versionId === input.versionId,
    );
    if (!version || version.revision !== input.revision)
      throw new ConflictException('合同条款已变化，请重新打开更正');
    const before = termsOf(version);
    const after = termsOf(input);
    for (const key of [
      'rentAmount',
      'waterUnitPrice',
      'powerUnitPrice',
    ] as const) {
      if (before[key] !== after[key] && after[key] <= 0)
        throw new BadRequestException('租金及水电单价须大于零');
    }
    if (hash(before) === hash(after))
      throw new BadRequestException('请先修改合同内容');
    if (hash(before.fees) !== hash(after.fees)) {
      const allowed = new Set(
        [...before.fees, ...(await manager.getRepository(FeeType).find())].map(
          (f) => f.name,
        ),
      );
      if (
        new Set(after.fees.map((f) => f.name.toLowerCase())).size !==
          after.fees.length ||
        after.fees.some(
          (f) =>
            !allowed.has(f.name) ||
            isNetworkFee(f.name) ||
            f.amount > 99999999.99,
        )
      )
        throw new BadRequestException('请核对附加费类型、重复名称和金额');
    }
    const financial =
      hash({ ...before, note: '' }) !== hash({ ...after, note: '' });
    const plan = financial
      ? await this.charges.preview(
          manager,
          lease,
          version.versionId,
          before,
          after,
        )
      : null;
    const lines = (plan?.changes ?? []).map(
      ({ bill, name, collected, refund, amount }) => ({
        ref: bill.ref,
        name,
        periodStart: String(bill.periodStart),
        periodEnd: String(bill.periodEnd),
        collected,
        refund,
        amount,
      }),
    );
    if (lines.length && !canAdjust)
      throw new ForbiddenException('更正涉及已出账费用，需要账单调整权限');
    return {
      before,
      after,
      plan,
      preview: {
        lines,
        token: hash([
          version.revision,
          after,
          input.reason.trim(),
          plan?.revisions,
          plan?.payments,
          lines,
        ]),
      },
    };
  }

  /** 顺序与抄表更正一致，先锁房间表计，再锁租约并重新取条款。 */
  private async lockLease(manager: EntityManager, id: string, replay = false) {
    const repo = manager.getRepository(Lease);
    const lease = await repo.findOneBy({ id });
    if (!lease) throw new NotFoundException('租约不存在');
    await this.charges.lockMeters(manager, lease.roomId);
    await repo.findOneOrFail({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    return this.loadLease(manager, id, replay);
  }

  private async loadLease(manager: EntityManager, id: string, replay = false) {
    const lease = await manager
      .getRepository(Lease)
      .findOne({ where: { id }, relations: { fees: true } });
    if (!lease || !isImportedLeaseManaged(lease.importHandover))
      throw new NotFoundException('租约不存在');
    if (!replay) this.assertEditable(lease);
    return lease;
  }

  private assertEditable(lease: Lease) {
    if (
      ![LeaseStatus.PENDING_PAYMENT, ...EFFECTIVE_LEASE_STATUSES].includes(
        lease.status,
      )
    )
      throw new BadRequestException('仅履约中的租约可以更正录入');
  }
}
