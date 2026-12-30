import { IsString, Matches, MaxLength } from 'class-validator';
export class MoveInInputDto {
  @IsString() @Matches(/\S/) @MaxLength(500) note: string;
}
export class MoveInDto extends MoveInInputDto {
  receivedAt: Date;
  operatorId: string;
  operatorName?: string;
}
