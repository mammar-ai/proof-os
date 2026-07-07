import { Injectable } from '@nestjs/common';
import { WebPushSender } from './web-push.sender';
import { ResendEmailSender } from './resend-email.sender';

export interface NotificationSendResult {
  ok: boolean;
  error?: string;
}

export interface NotificationToSend {
  userId: string;
  channel: 'push' | 'email';
  templateKey: string;
  payload: Record<string, unknown>;
}

export const NOTIFICATION_SENDER = Symbol('NOTIFICATION_SENDER');

export interface NotificationSender {
  send(notification: NotificationToSend): Promise<NotificationSendResult>;
}

/**
 * No push-notification infrastructure (no service worker, no VAPID keys, no
 * subscription storage in apps/web) and no email-provider account exist in
 * this environment -- the same class of external-account gap M7 hit for
 * Render/Vercel/hosted Supabase. This stub logs and reports success so every
 * other part of the pipeline (budget tracking, retries, the audit trail,
 * status transitions) is exercised for real; only the actual "call a real
 * provider" step is deferred. A real implementation plugs in by implementing
 * NotificationSender and being registered under NOTIFICATION_SENDER instead
 * of this class in notifications.module's providers.
 */
export class ConsoleNotificationSender implements NotificationSender {
  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    // eslint-disable-next-line no-console
    console.log(`[notification:${notification.channel}] ${notification.templateKey}`, notification.payload);
    return { ok: true };
  }
}

/**
 * The real sender: routes push notifications through the VAPID Web Push sender
 * and everything else through the Resend email sender. Registered under
 * NOTIFICATION_SENDER in app.module. If the relevant provider env vars
 * (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / RESEND_API_KEY) are absent, each
 * sender returns { ok: false, error } rather than throwing, so the dispatcher's
 * existing retry/backoff/audit logic handles the failure normally.
 *
 * ConsoleNotificationSender above is intentionally kept: swap it back in here
 * for local development when no VAPID/Resend keys are configured, to exercise
 * the full pipeline without a real provider.
 */
@Injectable()
export class RealNotificationSender implements NotificationSender {
  constructor(
    private readonly push: WebPushSender,
    private readonly email: ResendEmailSender,
  ) {}

  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    if (notification.channel === 'push') return this.push.send(notification);
    return this.email.send(notification);
  }
}
