import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
import { ReceiptsController } from './modules/receipts/receipts.controller';
import { ReceiptsService } from './modules/receipts/receipts.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [
    AppController,
    HealthController,
    UsersController,
    RingController,
    GradingController,
    ProviderConfigController,
    ChecklistDraftController,
    ReceiptsController,
  ],
  providers: [
    AppService,
    SupabaseService,
    RingService,
    GradingService,
    EncryptionService,
    ProviderConfigService,
    ChecklistDraftService,
    ReceiptsService,
  ],
})
export class AppModule {}
