import { MeterScope, MeterType } from '../../apartments/entities/meter.entity';
import { MeterReading } from '../../apartments/entities/meter-reading.entity';
import { MeterTransitionDto } from '../../apartments';

/**
 * 抄表读数响应（扁平化归属信息）：让用户一眼知道是哪个公寓哪个房间、哪个月份的
 * 水表/电表读数，无需再顺着 meter → room → apartment 关联链自取。
 */
export class MeterReadingResponseDto {
  id: string;

  /** 读数归属月份（当月 1 号 UTC 零点） */
  month: Date;

  /** 表盘读数 */
  value: number;

  /** 换表/回零累计衔接量 */
  usageOffset: number;

  transition?: MeterTransitionDto | null;

  note?: string | null;

  /** 表计类型：水表 / 电表 */
  meterType: MeterType;

  /** 表计范围：房间分表 / 公寓总表 */
  meterScope: MeterScope;

  /** 表号 */
  meterCode: string;

  /** 分表读数归属租约 */
  leaseId?: string | null;

  /** 总表读数归属拿房合同 */
  masterLeaseId?: string | null;

  /** 分表读数归属房间（总表读数为 null） */
  roomId?: string | null;

  /** 分表读数归属房间号（总表读数为 null） */
  roomNo?: string | null;

  /** 房间所属公寓（总表读数取表计所属公寓） */
  apartmentId?: string | null;

  /** 公寓名 */
  apartmentName?: string | null;

  /** 最近一次更正时间（未更正为 null） */
  correctedAt?: Date | null;

  /** 最近一次更正原因 */
  correctionNote?: string | null;

  createdAt: Date;

  updatedAt: Date;
}

/** 抄表读物实体 → 扁平响应（公寓优先取房间所属，总表回落表计所属公寓） */
export const toMeterReadingResponse = (
  reading: MeterReading,
): MeterReadingResponseDto => {
  const meter = reading.meter;
  const room = meter?.room;
  const apartment = room?.apartment ?? meter?.apartment;
  return {
    id: reading.id,
    month: reading.month,
    value: reading.value,
    usageOffset: reading.usageOffset,
    transition: reading.transition,
    note: reading.note,
    meterType: meter.type,
    meterScope: meter.scope,
    meterCode: meter.code,
    leaseId: reading.leaseId,
    masterLeaseId: reading.masterLeaseId,
    roomId: room?.id ?? null,
    roomNo: room?.roomNo ?? null,
    apartmentId: apartment?.id ?? null,
    apartmentName: apartment?.name ?? null,
    correctedAt: reading.correctedAt,
    correctionNote: reading.correctionNote,
    createdAt: reading.createdAt,
    updatedAt: reading.updatedAt,
  };
};
