import { PaymentMethod } from '../../../shared/payment-method.enum';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { WorkOrderStatus, WorkOrderType } from '../entities/work-order.entity';

export enum WorkOrderScope {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
}

export class ListWorkOrdersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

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

export class CreateWorkOrderDto {
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsUUID()
  apartmentId: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  roomIds: string[];

  @IsEnum(WorkOrderType)
  type: WorkOrderType;

  @IsBoolean()
  affectsRental: boolean;

  @IsDateString()
  expectedCompletionAt: string;

  @IsString()
  @IsNotEmpty()
  description: string;
}

export class TransferWorkOrderDto {
  @IsUUID()
  assigneeId: string;
}

export class CompleteWorkOrderDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cost: number;
}

export class RecordRepairDto extends CompleteWorkOrderDto {
  @IsUUID() requestId: string;
  @IsUUID() apartmentId: string;
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  roomIds: string[];
  @IsString() @IsNotEmpty() description: string;
  /** 已实际付清时填写，缺省保留待付。 */
  @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
}

class WorkOrderApartmentDto {
  id: string;
  name: string;
}

class WorkOrderRoomDto {
  id: string;
  roomNo: string;
}

export class AssignmentDto {
  at: string;
  name: string;
}
export class WorkOrderDto {
  assignments: AssignmentDto[];
  id: string;
  apartmentId: string;
  apartment: WorkOrderApartmentDto;
  rooms: WorkOrderRoomDto[];
  type: WorkOrderType;
  description: string;
  status: WorkOrderStatus;
  affectsRental: boolean;
  expectedCompletionAt: Date;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: '完工时填报的实际支出，填报前为空',
  })
  cost: number | null;
  createdById: string;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;

  @ApiPropertyOptional({ type: String, nullable: true })
  assigneeId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  assignee?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  expenseId?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  completedAt?: Date | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  acceptedById?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  acceptedAt?: Date | null;
}
