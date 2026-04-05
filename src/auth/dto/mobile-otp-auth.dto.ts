import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNumberString, IsString, Length, MinLength } from 'class-validator';

export class MobileOtpAuthDto {
  @ApiProperty()
  @IsString()
  @MinLength(6)
  mobile: string;

  @ApiProperty()
  @IsNumberString()
  @Length(6, 6)
  otp: string;

  @ApiProperty({ enum: ['signup', 'signin'] })
  @IsString()
  @IsIn(['signup', 'signin'])
  intent: 'signup' | 'signin';
}
