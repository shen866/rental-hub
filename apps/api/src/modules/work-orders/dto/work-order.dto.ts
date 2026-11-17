import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  CostBearer,
  WorkOrderStatus,
  WorkOrderType,
} from '../entities/work-order.entity';

export enum WorkOrderScope {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

export class ListWorkOrdersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(WorkOrderScope)
  scope?: WorkOrderScope;

  @IsOptional()
  @IsEnum(WorkOrderStatus)
  status?: WorkOrderStatus;

  @IsOptional()
  @IsEnum(WorkOrderType)
  type?: WorkOrderType;

  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class CreateWorkOrderDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  roomIds: string[];

  @IsEnum(WorkOrderType)
  type: WorkOrderType;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  @IsOptional()
  @IsString()
  assignee?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  startDate?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  endDate?: string;
}

export class AssignWorkOrderDto {
  @IsString()
  @IsNotEmpty()
  assignee: string;
}

export class CompleteWorkOrderDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cost?: number;

  @IsOptional()
  @IsEnum(CostBearer)
  costBearer?: CostBearer;
}

class WorkOrderApartmentDto {
  id: string;
  name: string;
}

class WorkOrderRoomDto {
  id: string;
  roomNo: string;
}

export class WorkOrderDto {
  id: string;
  apartmentId: string;
  apartment: WorkOrderApartmentDto;
  rooms: WorkOrderRoomDto[];
  type: WorkOrderType;
  description: string;
  status: WorkOrderStatus;
  cost: number;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;

  @ApiPropertyOptional({ type: String, nullable: true })
  assignee?: string | null;

  @ApiPropertyOptional({ enum: CostBearer, nullable: true })
  costBearer?: CostBearer | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  expenseId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  billId?: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  startDate: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  endDate: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  completedAt?: Date | null;
}
