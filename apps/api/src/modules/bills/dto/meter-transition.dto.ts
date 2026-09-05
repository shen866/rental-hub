import {
  IsEnum,
  IsNumber,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export enum MeterTransitionKind {
  REPLACEMENT = 'REPLACEMENT',
  RESET = 'RESET',
}

/** 换表/回零时的读数衔接；回零终值填写回零边界（如 10000）。 */
export class MeterTransitionDto {
  @IsEnum(MeterTransitionKind)
  kind: MeterTransitionKind;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  oldFinalValue: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  newInitialValue: number;

  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}
