import { ApiProperty } from '@nestjs/swagger';
import { IsNumberString, IsString, Length, MinLength } from 'class-validator';

export class MobileSignupDto {
  @ApiProperty()
  @IsString()
  @MinLength(6)
  mobile: string;

  @ApiProperty()
  @IsNumberString()
  @Length(6, 6)
  otp: string;
}
