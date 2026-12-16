import { Body, Controller, Header, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { InquiriesService } from './inquiries.service.js';

@Controller('inquiries')
export class InquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}
  @Post() @Header('Cache-Control','no-store')
  @Throttle({default:{limit:5,ttl:60000}})
  create(@Body() body: unknown) { return this.inquiries.create(body); }
}
