import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { CostBearer, WorkOrderType } from '../entities/work-order.entity';

export class CreateWorkOrderDto {
  @IsUUID()
  roomId: string;

  @IsEnum(WorkOrderType)
  type: WorkOrderType;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsOptional()
  @IsString()
  assignee?: string;
}

export class AssignWorkOrderDto {
  @IsString()
  @IsNotEmpty()
  assignee: string;
}

export class CompleteWorkOrderDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cost: number;

  @IsEnum(CostBearer)
  costBearer: CostBearer;
}
