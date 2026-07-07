import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { WeekCardService } from './week-card.service';

@Controller('week-cards')
@UseGuards(SupabaseAuthGuard)
export class WeekCardController {
  constructor(private readonly service: WeekCardService) {}

  @Post('compose')
  async compose(@Body('weeklyReviewId') weeklyReviewId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.composeFromReview(user.id, weeklyReviewId);
  }
}
