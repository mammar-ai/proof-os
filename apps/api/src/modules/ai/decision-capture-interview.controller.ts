import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { DecisionCaptureInterviewService } from './decision-capture-interview.service';

@Controller('ai/decision-capture')
@UseGuards(SupabaseAuthGuard)
export class DecisionCaptureInterviewController {
  constructor(private readonly service: DecisionCaptureInterviewService) {}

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
  async complete(@Param('sessionId') sessionId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.completeInterview(sessionId, user.id);
  }
}
