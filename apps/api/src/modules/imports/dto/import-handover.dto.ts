import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RentCycle } from '../../leases/entities/lease.entity';

export class OpeningBillValueDto {
  @ApiProperty() @IsUUID() billId: string;
  @ApiProperty()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  paidAmount: number;
}

export class ImportHandoverDto {
  @ApiPropertyOptional({
    type: [OpeningBillValueDto],
    description: '同时核实本租约的期初已收，不生成现金流水',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => OpeningBillValueDto)
  openingBills?: OpeningBillValueDto[];
  @ApiPropertyOptional({
    enum: ['METERED', 'FIXED', 'INCLUDED'],
    description: '水费计费方式：按表、固定费或包含在租金内',
  })
  @IsOptional()
  @IsIn(['METERED', 'FIXED', 'INCLUDED'])
  waterBillingMode?: 'METERED' | 'FIXED' | 'INCLUDED';

  @ApiPropertyOptional({
    enum: ['METERED', 'FIXED', 'INCLUDED'],
    description: '电费计费方式：按表、固定费或包含在租金内',
  })
  @IsOptional()
  @IsIn(['METERED', 'FIXED', 'INCLUDED'])
  powerBillingMode?: 'METERED' | 'FIXED' | 'INCLUDED';

  @ApiPropertyOptional({ description: '每租金账期固定水费' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  waterFixedAmount?: number;

  @ApiPropertyOptional({ description: '每租金账期固定电费' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  powerFixedAmount?: number;

  @ApiPropertyOptional({ description: '核实后的居住情况' })
  @IsOptional()
  @IsIn(['在住', '已退租'])
  occupancy?: '在住' | '已退租';

  @ApiPropertyOptional({
    description: '已退租时的实际退租日期：不早于起租日且不晚于今天',
  })
  @IsOptional()
  @IsDateString()
  terminatedDate?: string;

  @ApiPropertyOptional({ description: '合同期限核实结果' })
  @IsOptional()
  @IsIn(['固定期限', '不定期'])
  termType?: '固定期限' | '不定期';
  @ApiPropertyOptional({ description: '固定期限合同的结束日期' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
  @ApiPropertyOptional({ description: '首个未由旧账覆盖的租金账期开始日' })
  @IsOptional()
  @IsDateString()
  rentFrom?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  rentAmount?: number;
  @ApiPropertyOptional({ enum: RentCycle })
  @IsOptional()
  @IsEnum(RentCycle)
  rentCycle?: RentCycle;
  @ApiPropertyOptional({ description: '最后已结算水表读数 ID' })
  @IsOptional()
  @IsUUID()
  waterReadingId?: string;
  @ApiPropertyOptional({ description: '最后已结算电表读数 ID' })
  @IsOptional()
  @IsUUID()
  powerReadingId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  waterUnitPrice?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  powerUnitPrice?: number;
  @ApiPropertyOptional({
    description: '房租押金截至数据截止日前一日的累计已收',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  depositPaid?: number;
  @ApiPropertyOptional({
    description: '房租押金截至数据截止日前一日的累计已退',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  depositRefunded?: number;
  @ApiPropertyOptional({
    description: '房租押金截至数据截止日前一日的累计已抵扣',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  depositDeducted?: number;
  @ApiPropertyOptional({
    description: '钥匙押金截至数据截止日前一日的累计已收',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  keyDepositPaid?: number;
  @ApiPropertyOptional({
    description: '钥匙押金截至数据截止日前一日的累计已退',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  keyDepositRefunded?: number;
  @ApiPropertyOptional({
    description: '钥匙押金截至数据截止日前一日的累计已抵扣',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  keyDepositDeducted?: number;
  @ApiProperty({
    description: '确认旧账覆盖范围及未结算用量归属，允许新系统接续',
  })
  @IsBoolean()
  confirmed: boolean;
}
export class VerifyOpeningBillDto {
  @ApiProperty({ description: '截至数据截止日前一日的累计已收' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  paidAmount: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dueDate?: string;
}
