import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsUUID,
  IsNumber,
  Min,
  Max,
  IsString,
  Matches,
  MaxLength,
  IsArray,
  ArrayNotEmpty,
  ArrayMaxSize,
  ArrayUnique,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ApartmentRoomQueryDto extends PaginationQueryDto {
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  keyword?: string;
}
export class ApartmentRoomDto {
  id: string;
  roomNo: string;
  @ApiProperty({ type: Number, nullable: true }) targetRent: number | null;
}
export class RoomNumberDto {
  @IsString() @Matches(/\S/) @MaxLength(100) roomNo: string;
}
export class RoomRentDto {
  @IsUUID() id: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(32)
  layout?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(16)
  direction?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999999)
  area?: number;

  @ValidateIf((_, v) => v !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  targetRent?: number;
}
export class RoomRentsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(1000)
  @ArrayUnique((room: RoomRentDto) => room?.id)
  @ValidateNested({ each: true })
  @Type(() => RoomRentDto)
  rooms: RoomRentDto[];
}

export class RemoveRoomsDto {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: 100,
    uniqueItems: true,
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  roomIds: string[];
}
