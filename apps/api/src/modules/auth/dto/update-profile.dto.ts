import { ContactPhoneDto } from '../../../common/dto/contact-phone.dto';
import { IsString, Matches, MaxLength } from 'class-validator';

export class UpdateProfileDto extends ContactPhoneDto {
  @IsString() @Matches(/\S/) @MaxLength(100) username: string;
}
