import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './modules/health/health.controller';
import { UsersController } from './modules/users/users.controller';
import { RingController } from './modules/ring/ring.controller';
import { RingService } from './modules/ring/ring.service';
import { SupabaseService } from './modules/supabase/supabase.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [AppController, HealthController, UsersController, RingController],
  providers: [AppService, SupabaseService, RingService],
})
export class AppModule {}
