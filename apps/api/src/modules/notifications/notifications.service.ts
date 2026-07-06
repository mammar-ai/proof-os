import { Injectable } from '@nestjs/common';

/**
 * Minimal placeholder -- Task 3 (a separate, later task) replaces this with
 * the real producer chain (Verdict Drop -> Comeback Protocol -> checklist-
 * in-progress -> ring-expiring). This task only needs the module to compile
 * and the dispatch controller to have something to call.
 */
@Injectable()
export class NotificationsService {
  async runProducersForAllUsers(): Promise<void> {}
}
