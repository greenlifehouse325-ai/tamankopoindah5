import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getInfo() {
    return { service: 'taman-kopo-indah-api', version: '0.1.0' };
  }
}
