import { BadRequestException, ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { addMoney, mulMoney } from '../../../common/utils/money.util';
import { businessToday } from '../../../common/utils/date.util';
import { Meter, MeterType } from '../entities/meter.entity';
import { MeterReading } from '../entities/meter-reading.entity';
import type {
  UtilityReadingDto,
  UtilitySnapshot,
  DialDto,
} from '../dto/utility-reading.dto';
import { saveMeterReading } from './save-meter-reading';
import { nextUsageOffset } from './meter-usage';

/** 水表读数保存同次双表快照，软删的更正前版本仍可回查。 */
export async function utilityHistory(
  manager: EntityManager,
  apartmentId: string,
  contract: string,
) {
  const meters = await manager.findBy(Meter, { apartmentId });
  const water = meters.find((m) => m.type === MeterType.WATER);
  const power = meters.find((m) => m.type === MeterType.POWER);
  const records = await manager
    .query<{ snapshot: UtilitySnapshot; replaced: boolean }[]>(
      `SELECT "utilitySnapshot" AS snapshot,"deletedAt" IS NOT NULL AS replaced FROM meter_readings WHERE "masterLeaseId"=$1 AND "utilitySnapshot" IS NOT NULL ORDER BY month DESC,"createdAt" DESC`,
      [contract],
    )
    .then((rows) => rows.map((r) => ({ ...r.snapshot, replaced: r.replaced })));
  // 续签接续同一块物理表，首月用量从上一份合同的最后表盘数起算。
  const [carry] = await manager.query<
    { day: string; water: number; power: number }[]
  >(
    `
    SELECT r."utilitySnapshot"->>'day' AS day,(r."utilitySnapshot"#>>'{water,value}')::float8 AS water,
    (r."utilitySnapshot"#>>'{power,value}')::float8 AS power
    FROM meter_readings r JOIN master_leases old ON old.id::text=r."masterLeaseId"
    JOIN master_leases current_contract ON current_contract.id=$1
    WHERE r."meterId"=$2 AND r."deletedAt" IS NULL AND r."utilitySnapshot" IS NOT NULL AND old."createdAt"<current_contract."createdAt"
    ORDER BY r.month DESC,r."createdAt" DESC LIMIT 1`,
    [contract, water?.id],
  );
  const base =
    carry ??
    (water?.initialValue != null && power?.initialValue != null
      ? {
          day: water.initialDate ?? '',
          water: water.initialValue,
          power: power.initialValue,
        }
      : undefined);
  return { base, records, water, power };
}

/** 调用方持有合同锁，起始读数与月读数允许在同月登记。 */
export async function recordUtilities(
  manager: EntityManager,
  apartmentId: string,
  masterLeaseId: string,
  input: UtilityReadingDto,
  operatorId: string,
) {
  const { base, records, water, power } = await utilityHistory(
    manager,
    apartmentId,
    masterLeaseId,
  );
  const [last, prior] = records.filter((r) => !r.replaced);
  const { day, reason } = input;
  if (last?.id !== (input.previousId ?? undefined))
    throw new ConflictException('读数已变化，请重新核对');
  if (day > businessToday()) throw new BadRequestException('不能提前抄表');
  if (!base || !water || !power) {
    if (
      input.water.price != null ||
      input.power.price != null ||
      input.water.transition ||
      input.power.transition ||
      last
    )
      throw new BadRequestException('请先核对起始数');
    for (const [type, meter, dial] of [
      [MeterType.WATER, water, input.water],
      [MeterType.POWER, power, input.power],
    ] as const)
      await manager.save(Meter, {
        ...meter,
        apartmentId,
        type,
        code: meter?.code ?? randomUUID(),
        initialDate: day,
        initialValue: dial.value,
      });
    return;
  }
  const correcting = last?.day.slice(0, 7) === day.slice(0, 7);
  const previous = correcting ? prior : last;
  if (day < (previous?.day ?? base.day))
    throw new BadRequestException('请按时间顺序登记');
  if (correcting) {
    if (!reason?.trim()) throw new BadRequestException('请填写更正原因');
    await manager.softDelete(MeterReading, [
      last.water.readingId,
      last.power.readingId,
    ]);
  }
  /** 同时校验换表衔接量与表盘终值。 */
  async function save(meter: Meter, start: number, dial: DialDto) {
    if (dial.price == null) throw new BadRequestException('请填写本期单价');
    const offset = nextUsageOffset(
      { value: start },
      dial.value,
      dial.transition,
    );
    const usage = addMoney(dial.value, offset, -start);
    const row = await saveMeterReading(
      manager,
      {
        meterId: meter.id,
        masterLeaseId,
        month: new Date(day),
        value: dial.value,
        note: reason,
      },
      dial.transition,
    );
    return {
      ...dial,
      start,
      usage,
      cost: mulMoney(usage, dial.price),
      readingId: row.id,
    };
  }
  const w = await save(water, previous?.water.value ?? base.water, input.water);
  const p = await save(power, previous?.power.value ?? base.power, input.power);
  const snapshot: UtilitySnapshot = {
    id: w.readingId,
    day,
    water: w,
    power: p,
    estimate: addMoney(w.cost, p.cost),
    reason,
    operatorId,
  };
  await manager.query(
    'UPDATE meter_readings SET "utilitySnapshot"=$1 WHERE id=$2',
    [snapshot, w.readingId],
  );
}
