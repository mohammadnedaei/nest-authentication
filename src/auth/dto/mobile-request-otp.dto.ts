import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, MinLength } from 'class-validator';

export class MobileRequestOtpDto {
  @ApiProperty()
  @IsString()
  @MinLength(6)
  mobile: string;

  @ApiProperty({ enum: ['signup', 'signin'] })
  @IsString()
  @IsIn(['signup', 'signin'])
  intent: 'signup' | 'signin';
}
