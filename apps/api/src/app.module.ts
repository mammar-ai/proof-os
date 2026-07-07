import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './modules/health/health.controller';
import { UsersController } from './modules/users/users.controller';
import { RingController } from './modules/ring/ring.controller';
import { RingService } from './modules/ring/ring.service';
import { SupabaseService } from './modules/supabase/supabase.service';
import { GradingController } from './modules/grading/grading.controller';
import { GradingService } from './modules/grading/grading.service';
import { EncryptionService } from './modules/ai/encryption.service';
import { ProviderConfigController } from './modules/ai/provider-config.controller';
import { ProviderConfigService } from './modules/ai/provider-config.service';
import { ChecklistDraftController } from './modules/ai/checklist-draft.controller';
import { ChecklistDraftService } from './modules/ai/checklist-draft.service';
import { WeeklyReviewController } from './modules/ai/weekly-review.controller';
import { WeeklyReviewService } from './modules/ai/weekly-review.service';
import { DecisionCaptureInterviewController } from './modules/ai/decision-capture-interview.controller';
import { DecisionCaptureInterviewService } from './modules/ai/decision-capture-interview.service';
import { ConversationService } from './modules/ai/conversation.service';
import { CitationVerificationService } from './modules/ai/citation-verification.service';
import { InsightMiningService } from './modules/ai/insight-mining.service';
import { ReceiptsController } from './modules/receipts/receipts.controller';
import { ReceiptsService } from './modules/receipts/receipts.service';
import { DispatcherService } from './modules/notifications/dispatcher.service';
import { NotificationsService } from './modules/notifications/notifications.service';
import { NotificationsController } from './modules/notifications/notifications.controller';
import { PushSubscriptionController } from './modules/notifications/push-subscription.controller';
import { NOTIFICATION_SENDER, ConsoleNotificationSender } from './modules/notifications/notification-sender';
import { AccountController } from './modules/account/account.controller';
import { AccountService } from './modules/account/account.service';
import { WeekCardController } from './modules/week-cards/week-card.controller';
import { WeekCardService } from './modules/week-cards/week-card.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), ScheduleModule.forRoot()],
  controllers: [
    AppController,
    HealthController,
    UsersController,
    RingController,
    GradingController,
    ProviderConfigController,
    ChecklistDraftController,
    WeeklyReviewController,
    DecisionCaptureInterviewController,
    ReceiptsController,
    NotificationsController,
    PushSubscriptionController,
    AccountController,
    WeekCardController,
  ],
  providers: [
    AppService,
    SupabaseService,
    RingService,
    GradingService,
    EncryptionService,
    ProviderConfigService,
    ChecklistDraftService,
    WeeklyReviewService,
    DecisionCaptureInterviewService,
    ConversationService,
    CitationVerificationService,
    InsightMiningService,
    ReceiptsService,
    DispatcherService,
    NotificationsService,
    { provide: NOTIFICATION_SENDER, useClass: ConsoleNotificationSender },
    AccountService,
    WeekCardService,
  ],
})
export class AppModule {}
