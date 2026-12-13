/** 智能复核契约。客户端只提交操作，原始证据、风险和放行状态由服务端持有。 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  Max,
  IsBoolean,
} from 'class-validator';

export class SourceCellDto {
  ref!: string;
  row!: number;
  col!: number;
  bottom!: number;
  right!: number;
  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
    nullable: true,
  })
  raw!: string | number | boolean | null;
  display!: string;
  format?: string;
  type?: string;
  formula?: string;
  hidden!: boolean;
  style?: string;
  status!: string;
}
export class SemanticMatchDto {
  target!: string;
  key!: string;
  score!: number;
  margin!: number;
  approved!: boolean;
}
export class SmartFieldDto {
  recommendation?: string;
  recommendedBy?: string;
  semantic?: SemanticMatchDto;
  label!: string;
  labels!: string[];
  ref!: string;
  candidates!: string[];
  /** 独立来源策略允许的候选键，仍须通过正式字段匹配。 */
  accepted?: string;
  suggestion?: string;
  reason?: string;
  field?: string;
  source?: string;
  correction?: string;
  excluded?: boolean;
  selected?: string;
  normalized?: string;
  status?: string;
  code?: string;
  message?: string;
}
export class SmartRecordDto {
  periodHint?: string;
  id!: string;
  fields!: SmartFieldDto[];
  /** 用户明确补录的缺失值，独立保留，不能覆盖已有来源。 */
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  supplements?: Record<string, string>;
  excluded?: boolean;
  rowNumber?: number;
  issue?: string;
}
export class SmartRegionDto {
  plan?: string;
  needsApproval?: boolean;
  range!: string;
  layout!: string;
  header!: number;
  start?: number;
  reasons!: string[];
  records!: SmartRecordDto[];
  target?: string;
  confirmed?: boolean;
  excluded?: boolean;
  issue?: string;
}
export class SmartSheetDto {
  name!: string;
  date1904!: boolean;
  cells!: SourceCellDto[];
  regions!: SmartRegionDto[];
  diagnostics!: string;
  degraded!: boolean;
  excluded!: string[];
}
export class SmartReviewDto {
  assistance?: string;
  modelVersion?: string;
  modelCalls?: number;
  version!: string;
  sheets!: SmartSheetDto[];
  operations!: number;
  /** 由当前批次及在库对象生成的关联摘要，仅当前版本有效。 */
  links!: string[];
  confirmedLinks?: string;
  linkDigest?: string;
}
const actions = [
  'region',
  'acceptPlan',
  'delete',
  'excludeRegion',
  'excludeRecord',
  'excludeCell',
  'field',
  'supplement',
  'reset',
  'links',
  'recognize',
] as const;
export class SmartActionDto {
  @IsString() @MaxLength(64) digest!: string;
  @IsDateString() updatedAt!: string;
  @ApiProperty({ enum: actions })
  @IsIn(actions)
  action!: (typeof actions)[number];
  @IsOptional() @IsString() @MaxLength(31) sheet?: string;
  @IsOptional() @IsString() @MaxLength(32) range?: string;
  @IsOptional() @IsString() @MaxLength(32) nextRange?: string;
  @IsOptional()
  @IsIn(['row', 'column', 'form', 'repeat', 'unpivot', 'combined'])
  layout?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1002) header?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1002) start?: number;
  @IsOptional() @IsString() @MaxLength(30) target?: string;
  @IsOptional() @IsString() @MaxLength(128) record?: string;
  @IsOptional() @IsString() @MaxLength(32) label?: string;
  @IsOptional() @IsString() @MaxLength(32) ref?: string;
  @IsOptional() @IsString() @MaxLength(128) field?: string;
  @IsOptional() @IsString() @MaxLength(2000) correction?: string;
  @IsOptional() @IsBoolean() bulk?: boolean;
}
