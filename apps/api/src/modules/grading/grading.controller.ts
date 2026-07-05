import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { GradingService, type GradeInput, type GradeResult } from './grading.service';

@Controller('decisions')
@UseGuards(SupabaseAuthGuard)
export class GradingController {
  constructor(private readonly gradingService: GradingService) {}

  @Post(':id/grade')
  async grade(
    @Param('id') id: string,
    @Body() body: GradeInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GradeResult> {
    return this.gradingService.grade(user.id, id, body);
  }

  @Post(':id/grade/revise')
  async revise(
    @Param('id') id: string,
    @Body() body: GradeInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GradeResult> {
    return this.gradingService.revise(user.id, id, body);
  }
}
