import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { validateEnvironment } from './config/environment.js';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ContentController } from './content/content.controller.js';
import { ContentService } from './content/content.service.js';
import { InquiriesController } from './inquiries/inquiries.controller.js';
import { InquiriesService } from './inquiries/inquiries.service.js';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ttl:60000,limit:120}]),
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
  ],
  controllers: [AppController, ContentController, InquiriesController],
  providers: [AppService, ContentService, InquiriesService, {provide:APP_GUARD,useClass:ThrottlerGuard}],
})
export class AppModule {}
