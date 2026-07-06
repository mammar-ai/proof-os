import { Body, Controller, Delete, Get, Param, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AccountService } from './account.service';

@Controller('account')
@UseGuards(SupabaseAuthGuard)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('export')
  async export(@CurrentUser() user: AuthenticatedUser) {
    return this.account.exportData(user.id);
  }

  @Delete('decisions/:id')
  async deleteDecision(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.account.deleteDecision(user.id, id);
  }

  @Delete('me')
  async deleteAccount(@CurrentUser() user: AuthenticatedUser) {
    return this.account.deleteAccount(user.id);
  }
}
