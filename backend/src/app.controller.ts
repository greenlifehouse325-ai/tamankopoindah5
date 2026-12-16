import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getInfo() {
    return this.appService.getInfo();
  }

  /** Liveness only: database readiness is not checked by this endpoint. */
  @Get('health')
  getHealth() {
    return { status: 'ok', service: 'taman-kopo-indah-api', check: 'liveness' };
  }
}
