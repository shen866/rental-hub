/** 可抄表房间（ACTIVE 租约房间 + 各房间最新水电读数） */
export class MeterReadingRoomDto {
  /** 租约 id */
  leaseId: string;

  /** 租客 id */
  tenantId: string;

  /** 房间 id */
  roomId: string;

  /** 房间号 */
  roomNo: string;

  /** 公寓 id */
  apartmentId: string;

  /** 公寓名称 */
  apartmentName: string;

  /** 最近一次水表读数日期（无读数时为 null） */
  lastWaterReadingDate: Date | null;

  /** 最近一次水表读数（无读数时为 null） */
  lastWaterValue: number | null;

  /** 最近一次电表读数日期（无读数时为 null） */
  lastPowerReadingDate: Date | null;

  /** 最近一次电表读数（无读数时为 null） */
  lastPowerValue: number | null;

  /** 下次出账日（无后续出账日时为 null） */
  nextBillingDate: Date | null;

  /** 是否即将出账：下次出账日距今 ≤ 3 天 */
  upcoming: boolean;

  /** 下次出账的后付周期水电读数是否已齐全（齐全则出账当天直接 UNPAID；首期无需抄表视为 true；非预告房间为 false） */
  readingsReady: boolean;
}
