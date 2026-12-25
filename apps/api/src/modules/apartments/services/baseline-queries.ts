import type { EntityManager } from 'typeorm';
import { Meter, type MeterType } from '../entities/meter.entity';
import { MeterReading } from '../entities/meter-reading.entity';
export function baselineById(manager: EntityManager, id: string) {
  return manager.getRepository(MeterReading).findOneBy({ id });
}
export async function baselineForMonth(
  manager: EntityManager,
  roomId: string,
  type: MeterType,
  month: Date,
) {
  const meter = await manager.getRepository(Meter).findOneBy({ roomId, type });
  return meter
    ? manager
        .getRepository(MeterReading)
        .findOneBy({ meterId: meter.id, month })
    : null;
}
