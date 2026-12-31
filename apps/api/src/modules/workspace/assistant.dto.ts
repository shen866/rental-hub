import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
  IsObject,
  IsUUID,
  IsInt,
  Min,
  IsIn,
  Max,
} from 'class-validator';
import { ScopeSelectionDto } from '../operating-scope';
export class AssistantContextTurnDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @Matches(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/, { each: true })
  tools!: string[];
}

export class AssistantSessionInputDto {
  @IsUUID('4') id!: string;
  @IsUUID('4') requestId!: string;
  @IsInt() @Min(0) @Max(2147483646) revision!: number;
  @IsOptional()
  @IsIn(['receivables', 'vacancy', 'today', 'clarify'])
  fallback?: string;
}

export class AssistantQuestionDto extends ScopeSelectionDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AssistantContextTurnDto)
  context?: AssistantContextTurnDto[];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AssistantSessionInputDto)
  session?: AssistantSessionInputDto;
  @IsString() @Matches(/\S/) @MaxLength(120) question!: string;
}
export class AssistantMetricDto {
  label!: string;
  value!: number;
  unit!: string;
}

export class AssistantCardDto {
  id!: string;
  name!: string;
  @ApiProperty({ enum: ['ok', 'unavailable', 'incomplete', 'failed'] })
  status!: 'ok' | 'unavailable' | 'incomplete' | 'failed';
  businessDay?: string;
  covered?: number;
  total?: number;
  metrics?: AssistantMetricDto[];
}

export class AssistantAnswerDto {
  local?: boolean;
  guide?: boolean;
  cards?: AssistantCardDto[];
  summary?: string;
  answer!: string;
  sources!: string[];
}

export class AssistantHistoryQueryDto extends ScopeSelectionDto {
  @IsOptional() @IsUUID('4') sessionId?: string;
}
export class DeleteAssistantSessionDto extends ScopeSelectionDto {
  @IsUUID('4') sessionId!: string;
  @IsInt() @Min(1) @Max(2147483647) revision!: number;
  @IsString() @MaxLength(120) expectedTitle!: string;
}
export class RenameAssistantSessionDto extends DeleteAssistantSessionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/^[^\r\n]+$/)
  @MaxLength(120)
  title!: string;
}
export class AssistantSessionDto {
  id!: string;
  title!: string;
  revision!: number;
  updatedAt!: string;
}
export class AssistantTurnDto {
  ordinal!: number;
  input!: string;
  apartmentId?: string;
  createdAt!: string;
  reply!: AssistantAnswerDto;
}
export class AssistantHistoryDto {
  sessions!: AssistantSessionDto[];
  active?: string;
  turns!: AssistantTurnDto[];
}
