import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseService } from '../supabase/supabase.service';

interface SubscribeBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

@Controller('push-subscriptions')
@UseGuards(SupabaseAuthGuard)
export class PushSubscriptionController {
  constructor(private readonly supabase: SupabaseService) {}

  @Post()
  async subscribe(@Body() body: SubscribeBody, @CurrentUser() user: AuthenticatedUser) {
    const { error } = await this.supabase.client.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth_key: body.keys.auth,
      },
      { onConflict: 'endpoint' },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }
}
