import { Body, Controller, Delete, ForbiddenException, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { TwoFactorService } from './two-factor.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user.type';
import { TwoFactorCodeDto } from './dto/two-factor-code.dto';

@ApiTags('Two-Factor Authentication')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('auth/2fa')
export class TwoFactorController {
  constructor(private readonly twoFactorService: TwoFactorService) {}

  private assertOwner(authUser: AuthUser, userId: string) {
    if (authUser.userId !== userId) {
      throw new ForbiddenException('You can only manage your own 2FA');
    }
  }

  @Post('users/:userId/setup')
  @ApiOperation({ summary: 'Set up two-factor authentication' })
  async setup(@CurrentUser() authUser: AuthUser, @Param('userId') userId: string) {
    this.assertOwner(authUser, userId);
    return this.twoFactorService.setupTwoFactor(userId);
  }

  @Post('users/:userId/verify-enable')
  @ApiOperation({ summary: 'Verify code and enable 2FA' })
  async verifyAndEnable(@CurrentUser() authUser: AuthUser, @Param('userId') userId: string, @Body() body: TwoFactorCodeDto) {
    this.assertOwner(authUser, userId);
    return this.twoFactorService.verifyAndEnable(userId, body.code);
  }

  @Post('users/:userId/verify')
  @ApiOperation({ summary: 'Verify 2FA code' })
  async verify(@CurrentUser() authUser: AuthUser, @Param('userId') userId: string, @Body() body: TwoFactorCodeDto) {
    this.assertOwner(authUser, userId);
    const isValid = await this.twoFactorService.verify(userId, body.code);
    return { valid: isValid };
  }

  @Delete('users/:userId')
  @ApiOperation({ summary: 'Disable two-factor authentication' })
  async disable(@CurrentUser() authUser: AuthUser, @Param('userId') userId: string, @Body() body: TwoFactorCodeDto) {
    this.assertOwner(authUser, userId);
    return this.twoFactorService.disable(userId, body.code);
  }

  @Post('users/:userId/backup-codes/regenerate')
  @ApiOperation({ summary: 'Regenerate backup codes' })
  async regenerateBackupCodes(@CurrentUser() authUser: AuthUser, @Param('userId') userId: string, @Body() body: TwoFactorCodeDto) {
    this.assertOwner(authUser, userId);
    return this.twoFactorService.regenerateBackupCodes(userId, body.code);
  }

  @Get('users/:userId/status')
  @ApiOperation({ summary: 'Get 2FA status for user' })
  async getStatus(@CurrentUser() authUser: AuthUser, @Param('userId') userId: string) {
    this.assertOwner(authUser, userId);
    return this.twoFactorService.getStatus(userId);
  }
}
