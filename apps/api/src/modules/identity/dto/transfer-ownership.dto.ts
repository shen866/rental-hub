import { IsNotEmpty, IsString } from 'class-validator';

export class TransferOwnershipDto {
  @IsString()
  @IsNotEmpty()
  password: string;
}
