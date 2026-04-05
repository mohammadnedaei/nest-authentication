import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class TwoFactorCodeDto {
  @ApiProperty()
  @IsString()
  @MinLength(6)
  code: string;
}
