import { Inject, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { NOTIFICATION_SENDER, type NotificationSender } from './notification-sender';

const MAX_ATTEMPTS = 5;

@Injectable()
export class DispatcherService {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(NOTIFICATION_SENDER) private readonly sender: NotificationSender,
  ) {}

  /**
   * Render's free tier (this project's chosen host, per M7) spins the
   * process down after ~15 min idle; a sleeping process's in-process cron
   * does not fire. This decorator keeps things working locally and on an
   * always-on host, but production reliability on a free tier also needs an
   * external pinger hitting POST /notifications/dispatch (see
   * notifications.controller.ts) -- documented in docs/deployment.md.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    await this.dispatchPending();
  }

  /** Sends every currently-pending, due outbox row. Idempotent to call repeatedly. */
  async dispatchPending(): Promise<{ sent: number; failed: number }> {
    const { data: rows } = await this.supabase.client
      .from('notification_outbox')
      .select('id, user_id, channel, template_key, payload, attempts')
      .eq('status', 'pending')
      .lte('scheduled_for', new Date().toISOString());

    let sent = 0;
    let failed = 0;
    for (const row of rows ?? []) {
      const result = await this.sender.send({
        userId: row.user_id,
        channel: row.channel,
        templateKey: row.template_key,
        payload: row.payload,
      });

      if (result.ok) {
        await this.supabase.client
          .from('notification_outbox')
          .update({ status: 'sent', sent_at: new Date().toISOString() })
          .eq('id', row.id);
        sent++;
      } else {
        const attempts = row.attempts + 1;
        await this.supabase.client
          .from('notification_outbox')
          .update({
            attempts,
            last_error: result.error ?? 'unknown error',
            status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
          })
          .eq('id', row.id);
        failed++;
      }
    }
    return { sent, failed };
  }
}
