import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ReceiptsService, type ReceiptRecord } from './receipts.service';

@Controller('receipts')
@UseGuards(SupabaseAuthGuard)
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  /** Evaluates for new milestones and returns any that just fired -- called on every Today-page load, matching "fires... on the next app open". */
  @Get('evaluate')
  async evaluate(@CurrentUser() user: AuthenticatedUser): Promise<ReceiptRecord[]> {
    return this.receiptsService.evaluate(user.id);
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser): Promise<ReceiptRecord[]> {
    return this.receiptsService.list(user.id);
  }

  @Post(':id/acknowledge')
  async acknowledge(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser): Promise<{ ok: true }> {
    await this.receiptsService.acknowledge(user.id, id);
    return { ok: true };
  }
}
