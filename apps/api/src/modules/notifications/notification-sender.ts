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
