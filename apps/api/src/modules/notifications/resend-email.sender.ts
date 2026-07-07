import { Injectable } from '@nestjs/common';
import { Resend } from 'resend';
import { SupabaseService } from '../supabase/supabase.service';
import type { NotificationSendResult, NotificationToSend } from './notification-sender';

@Injectable()
export class ResendEmailSender {
  private readonly resend: Resend | null;

  constructor(private readonly supabase: SupabaseService) {
    const apiKey = process.env.RESEND_API_KEY;
    // new Resend('') THROWS ("Missing API key"), which would crash NestJS DI
    // in any environment without RESEND_API_KEY set (local dev, CI, every e2e
    // booting the full AppModule). Construct only when the key is present; the
    // app always boots and send() degrades gracefully when it is absent.
    this.resend = apiKey ? new Resend(apiKey) : null;
  }

  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    if (!this.resend) {
      return { ok: false, error: 'RESEND_API_KEY not configured' };
    }

    const { data: user, error } = await this.supabase.client
      .from('users')
      .select('email')
      .eq('id', notification.userId)
      .maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!user?.email) return { ok: false, error: 'No email address on file' };

    try {
      await this.resend.emails.send({
        from: process.env.RESEND_FROM_ADDRESS ?? 'Proof OS <notifications@proof-os.example>',
        to: user.email,
        subject: String(notification.payload.subject ?? 'Proof OS'),
        text: String(notification.payload.why ?? notification.templateKey),
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
}
