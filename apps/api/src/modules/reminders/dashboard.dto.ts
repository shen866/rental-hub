import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { StatementView } from '../bills';
import { RoomStatus } from '../apartments/entities/room.entity';
import { LeaseStatus } from '../leases/entities/lease.entity';

export class CardQueryDto {
  /** 仅查询本人有效成员关系，按页读取。 */
  @ApiProperty({ type: [String], maxItems: 12 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',') : value,
  )
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(12)
  @IsUUID('4', { each: true })
  membershipIds: string[];
}

export class DashboardQueryDto {
  /** 单组织模式下指定公寓，公寓模式使用当前会话。 */
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /** 不传时汇总所有交租月份。 */
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  billingMonth?: string;
}

export class RoomCountDto {
  status: RoomStatus;
  count: number;
}
export class LeaseCountDto {
  status: LeaseStatus;
  count: number;
  planned: number;
  transfers: number;
  occupied: number;
}
export class StatementCountDto {
  view: StatementView;
  count: number;
  amount: number;
}
export class CardSummaryDto {
  membershipId: string;
  apartmentId: string;
  canViewLedger: boolean;
  rooms?: number;
  vacant?: number;
  plannedCheckouts?: number;
  collectibleCount?: number;
  collectibleAmount?: number;
  readingTasks?: number;
  unavailable: string[];
}
export class DashboardSummaryDto {
  rooms?: RoomCountDto[];
  leases?: LeaseCountDto[];
  statements?: StatementCountDto[];
}
