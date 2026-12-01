import type { MeterReadingResponseDto } from '@rental-hub/api-client';

export type ReadingPair = {
  key: string;
  month: string;
  location: string;
  recordedAt: string;
  water?: MeterReadingResponseDto;
  power?: MeterReadingResponseDto;
};

type ReadingGroup = {
  month: string;
  location: string;
  water: MeterReadingResponseDto[];
  power: MeterReadingResponseDto[];
};

function readingGroupKey(reading: MeterReadingResponseDto) {
  return JSON.stringify([
    reading.month,
    reading.apartmentId,
    reading.meterScope,
    reading.roomId,
    reading.leaseId,
    reading.masterLeaseId,
  ]);
}

function readingLocation(reading: MeterReadingResponseDto) {
  return reading.meterScope === 'APARTMENT'
    ? (reading.apartmentName ?? '公寓')
    : `${reading.roomNo ?? '未命名'} 房间`;
}

function latestInstant(a?: string, b?: string) {
  if (!a) return b ?? '';
  if (!b) return a;
  return a >= b ? a : b;
}

function byRecordedAtDesc(
  left: MeterReadingResponseDto,
  right: MeterReadingResponseDto,
) {
  return (
    right.createdAt.localeCompare(left.createdAt) ||
    right.id.localeCompare(left.id)
  );
}

/** 按物业、月份及合同归属分组，将同组水表和电表读数按记录时间一一配对。 */
export function pairReadings(readings: MeterReadingResponseDto[]) {
  const groups = new Map<string, ReadingGroup>();
  for (const reading of readings) {
    const key = readingGroupKey(reading);
    const group = groups.get(key) ?? {
      month: reading.month,
      location: readingLocation(reading),
      water: [],
      power: [],
    };
    if (reading.meterType === 'WATER') group.water.push(reading);
    if (reading.meterType === 'POWER') group.power.push(reading);
    groups.set(key, group);
  }

  return [...groups.entries()]
    .flatMap(([key, group]) => {
      const water = group.water.sort(byRecordedAtDesc);
      const power = group.power.sort(byRecordedAtDesc);
      return Array.from(
        { length: Math.max(water.length, power.length) },
        (_, index): ReadingPair => ({
          key: `${key}:${index}`,
          month: group.month,
          location: group.location,
          recordedAt: latestInstant(
            water[index]?.createdAt,
            power[index]?.createdAt,
          ),
          water: water[index],
          power: power[index],
        }),
      );
    })
    .sort(
      (left, right) =>
        right.month.localeCompare(left.month) ||
        right.recordedAt.localeCompare(left.recordedAt),
    );
}
