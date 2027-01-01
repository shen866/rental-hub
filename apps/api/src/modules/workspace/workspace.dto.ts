import { ApartmentStatus } from '../apartments/entities/apartment.entity';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsDateString,
  IsUUID,
  IsBoolean,
  MaxLength,
  ValidateIf,
  IsInt,
  Min,
  Max,
  Matches,
  IsIn,
  MinLength,
} from 'class-validator';
import { ScopeSelectionDto } from '../operating-scope';
import { RoomTimelineDto } from '../rental-properties';
import { StatementView } from '../bills';

export class WorkspaceQueryDto extends ScopeSelectionDto {
  @ApiPropertyOptional({
    description: '完整对账模式，任一授权公寓失败即返回 503',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  requireComplete?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(100)
  keyword?: string;
}

export class WorkspaceSummaryQueryDto extends WorkspaceQueryDto {
  @ValidateIf((_, value) => value !== undefined)
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  billingMonth?: string;
}
export class WorkspacePageQueryDto extends WorkspaceQueryDto {
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
  @ApiPropertyOptional({
    description: '沿用上一页返回的游标，409 时清空列表并重新查询',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(4096)
  cursor?: string;
}
export class WorkspaceRoomsQueryDto extends WorkspacePageQueryDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  vacantOnly?: boolean;
}
const leaseViews = [
  'ALL',
  'PENDING_MOVE_IN',
  'IN_EFFECT',
  'ENDING_SOON',
  'PENDING_CHECKOUT',
  'EXPIRED',
  'ENDED',
  'OCCUPIED',
  'EXPIRING',
  'CHECKOUT',
  'URGENT',
  'DEPOSITS',
  'HELD',
  'RETURNED',
  'UNCHARGED',
] as const;
export class WorkspaceLeasesQueryDto extends WorkspacePageQueryDto {
  @ApiPropertyOptional({ enum: ['ROOM', 'SIGNED'] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['ROOM', 'SIGNED'])
  sortBy?: 'ROOM' | 'SIGNED';

  @ApiPropertyOptional({ enum: ['WEEK', 'MONTH'] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['WEEK', 'MONTH'])
  startPeriod?: 'WEEK' | 'MONTH';

  @ApiPropertyOptional({ enum: leaseViews, default: 'OCCUPIED' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(leaseViews)
  view?: (typeof leaseViews)[number];
}
export class WorkspaceStatementsQueryDto extends WorkspacePageQueryDto {
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  leaseId?: string;

  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from?: string;

  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  kind?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  billingMonth?: string;
  @ApiPropertyOptional({
    enum: [...Object.values(StatementView), 'ALL'],
    default: 'COLLECTIBLE',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn([...Object.values(StatementView), 'ALL'])
  view?: StatementView | 'ALL';
}

class WorkspaceCoverageDto {
  @ApiProperty({ format: 'date' }) businessDay: string;
  @ApiProperty({ description: '本次有权访问的公寓数量，含加载失败的公寓' })
  scopeCount: number;
  @ApiProperty({
    description:
      '为 true 时数量与金额仅覆盖读取成功的公寓，不可作为完整对账结果',
  })
  partial: boolean;
  @ApiProperty({ type: [String] }) failedApartmentIds: string[];
}
class ApartmentLabelDto {
  apartmentId: string;
  apartmentName: string;
}
class WorkspaceCardDto extends ApartmentLabelDto {
  @ApiPropertyOptional({ description: '有公寓查看权限时返回' })
  address?: string;
  @ApiPropertyOptional({ enum: ApartmentStatus })
  status?: ApartmentStatus;
  rooms?: number;
  occupiedRooms?: number;
  vacant?: number;
  occupiedLeases?: number;
  expiring?: number;
  plannedCheckouts?: number;
  collectibleCount?: number;
  collectibleAmount?: number;
}
export class WorkspaceSummaryDto extends WorkspaceCoverageDto {
  @ApiProperty({
    type: [WorkspaceCardDto],
    description: '无对应权限的指标不返回',
  })
  apartments: WorkspaceCardDto[];
  rooms: number;
  occupiedRooms: number;
  vacant: number;
  occupiedLeases: number;
  expiring: number;
  plannedCheckouts: number;
  collectibleCount: number;
  collectibleAmount: number;
  roomScopeCount: number;
  leaseScopeCount: number;
  billScopeCount: number;
}
class WorkspacePageDto extends WorkspaceCoverageDto {
  total: number;
  @ApiPropertyOptional({ description: '末页或部分结果不返回游标' })
  nextCursor?: string;
}
class WorkspaceRoomDto extends RoomTimelineDto {
  apartmentName: string;
}
export class WorkspaceRoomsDto extends WorkspacePageDto {
  vacant: number;
  @ApiProperty({ type: [WorkspaceRoomDto] }) items: WorkspaceRoomDto[];
}
class LeaseRowDto extends ApartmentLabelDto {
  id: string;
  ref: string;
  roomId: string;
  @ApiProperty({ type: String, nullable: true }) roomNo: string | null;
  @ApiProperty({ type: String, nullable: true }) tenantName: string | null;
  @ApiProperty({ format: 'date' }) startDate: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) endDate:
    string | null;
  status: string;
  occupiesRoom: boolean;
  @ApiProperty({ type: String, format: 'date', nullable: true }) checkoutDate:
    string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) transferDate:
    string | null;
  expiring: boolean;
  expiringSoon: boolean;
  monthlyRent: number;
  depositAmount?: number;
  depositDueAmount?: number;
  roomBalance?: number;
  keyBalance?: number;
  received?: number;
}
export class WorkspaceLeasesDto extends WorkspacePageDto {
  expiringSoon: number;
  roomTotal?: number;
  keyTotal?: number;
  expiring: number;
  plannedCheckouts: number;
  @ApiProperty({ type: [LeaseRowDto] }) items: LeaseRowDto[];
}
class StatementRowDto extends ApartmentLabelDto {
  @ApiProperty({
    enum: [
      'PAID',
      'PARTIAL',
      'UNPAID',
      'PENDING',
      'REFUND',
      'WRITTEN_OFF',
      'VOID',
    ],
  })
  status: string;
  id: string;
  ref: string;
  leaseId: string;
  @ApiProperty({ type: String, nullable: true }) roomNo: string | null;
  @ApiProperty({ type: String, nullable: true }) tenantName: string | null;
  @ApiProperty({ format: 'date' }) dueDate: string;
  totalAmount: number;
  paidAmount: number;
  collectibleAmount: number;
  refundAmount: number;
}
export class WorkspaceStatementsDto extends WorkspacePageDto {
  @ApiProperty({ description: '全筛选范围待收金额，部分结果仅计成功公寓' })
  collectibleAmount: number;
  refundAmount: number;
  @ApiProperty({ type: [StatementRowDto] }) items: StatementRowDto[];
}
