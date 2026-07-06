import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { WeeklyReviewService } from './weekly-review.service';

@Controller('ai/weekly-review')
@UseGuards(SupabaseAuthGuard)
export class WeeklyReviewController {
  constructor(private readonly service: WeeklyReviewService) {}

  @Post('start')
  async start(@CurrentUser() user: AuthenticatedUser) {
    return this.service.startInterview(user.id);
  }

  @Post(':sessionId/turn')
  async turn(
    @Param('sessionId') sessionId: string,
    @Body('message') message: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.sendTurn(sessionId, user.id, message);
  }

  @Post(':sessionId/complete')
  async complete(
    @Param('sessionId') sessionId: string,
    @Body('timezone') timezone: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.completeInterview(sessionId, user.id, timezone ?? 'UTC');
  }
}
