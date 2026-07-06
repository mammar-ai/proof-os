import { Body, Controller, Delete, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ProviderConfigService, type SaveProviderConfigInput } from './provider-config.service';

@Controller('ai/provider-config')
@UseGuards(SupabaseAuthGuard)
export class ProviderConfigController {
  constructor(private readonly service: ProviderConfigService) {}

  @Post()
  async save(@Body() body: SaveProviderConfigInput, @CurrentUser() user: AuthenticatedUser) {
    return this.service.save(user.id, body);
  }

  @Delete()
  async remove(@CurrentUser() user: AuthenticatedUser): Promise<{ ok: true }> {
    await this.service.remove(user.id);
    return { ok: true };
  }
}
