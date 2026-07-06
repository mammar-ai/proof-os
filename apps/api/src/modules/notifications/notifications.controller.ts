import { Controller, Post, Headers, UnauthorizedException } from '@nestjs/common';
import { DispatcherService } from './dispatcher.service';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly dispatcher: DispatcherService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Guarded by a shared secret, not a user JWT -- this isn't a per-user
   * action, it's meant to be pinged by an external scheduler (see
   * dispatcher.service.ts's comment on why the in-process @Cron alone isn't
   * enough on Render's free tier).
   */
  @Post('dispatch')
  async dispatch(@Headers('x-dispatch-secret') secret: string) {
    const expected = process.env.NOTIFICATION_DISPATCH_SECRET;
    if (!expected || secret !== expected) {
      throw new UnauthorizedException();
    }
    await this.notifications.runProducersForAllUsers();
    return this.dispatcher.dispatchPending();
  }
}
