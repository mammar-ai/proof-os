import { Injectable } from '@nestjs/common';
import webpush from 'web-push';
import { SupabaseService } from '../supabase/supabase.service';
import type { NotificationSendResult, NotificationToSend } from './notification-sender';

@Injectable()
export class WebPushSender {
  private readonly vapidConfigured: boolean;

  constructor(private readonly supabase: SupabaseService) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    // web-push's setVapidDetails THROWS on empty/invalid keys. Calling it
    // unconditionally in the constructor would crash NestJS DI in any
    // environment without VAPID keys (local dev, CI, any e2e booting the full
    // AppModule). Guard it so the app always boots; send() then degrades
    // gracefully (returns { ok: false }) when keys are absent, letting the
    // dispatcher's existing retry/audit logic handle it as a normal failure.
    this.vapidConfigured = Boolean(publicKey && privateKey);
    if (this.vapidConfigured) {
      webpush.setVapidDetails('mailto:support@proof-os.example', publicKey!, privateKey!);
    }
  }

  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    if (!this.vapidConfigured) {
      return { ok: false, error: 'VAPID keys not configured' };
    }

    const { data: subs, error } = await this.supabase.client
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth_key')
      .eq('user_id', notification.userId);
    if (error) return { ok: false, error: error.message };
    if (!subs || subs.length === 0) {
      return { ok: false, error: 'No push subscription for this user' };
    }

    const body = JSON.stringify({
      title: 'Proof OS',
      body: String(notification.payload.why ?? notification.templateKey),
    });

    let anySent = false;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
          body,
        );
        anySent = true;
      } catch (e) {
        // A single stale subscription failing shouldn't fail the whole send
        // if another device's subscription succeeds -- but if this was the
        // only one, the error below surfaces.
        if (subs.length === 1) return { ok: false, error: (e as Error).message };
      }
    }
    return { ok: anySent, error: anySent ? undefined : 'All subscriptions failed' };
  }
}
