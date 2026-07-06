import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ChecklistDraftService, type ChecklistDraftOutcome } from './checklist-draft.service';

@Controller('ai/checklist-draft')
@UseGuards(SupabaseAuthGuard)
export class ChecklistDraftController {
  constructor(private readonly service: ChecklistDraftService) {}

  @Post()
  async draft(
    @Body('description') description: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ChecklistDraftOutcome> {
    return this.service.draft(user.id, description);
  }
}
