import { Controller, Get, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RingService, type RingToday } from './ring.service';

@Controller('ring')
export class RingController {
  constructor(private readonly ringService: RingService) {}

  @Get('today')
  @UseGuards(SupabaseAuthGuard)
  async today(@CurrentUser() user: AuthenticatedUser): Promise<RingToday> {
    return this.ringService.getToday(user.id);
  }
}
