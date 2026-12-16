import { BadRequestException, Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { ContentService } from '../content/content.service.js';

@Injectable()
export class InquiriesService implements OnModuleDestroy {
  private readonly database: DatabaseSync;
  constructor(@Inject(ConfigService) config: ConfigService, @Inject(ContentService) private readonly content: ContentService) {
    const filename = config.get<string>('INQUIRIES_DATABASE_FILE') || fileURLToPath(new URL('../../data/inquiries.sqlite',import.meta.url));
    if (filename !== ':memory:') mkdirSync(dirname(filename),{recursive:true});
    this.database = new DatabaseSync(filename);
    this.database.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS inquiries (
        id TEXT PRIMARY KEY, created_at TEXT NOT NULL, name TEXT NOT NULL,
        phone TEXT NOT NULL, email TEXT NOT NULL, interest TEXT NOT NULL,
        request TEXT NOT NULL, message TEXT NOT NULL, consent_at TEXT NOT NULL
      );`);
  }
  onModuleDestroy() { this.database.close(); }

  create(body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Data pesan tidak valid.');
    const values = body as Record<string, unknown>;
    const field = (name: string, min: number, max: number) => {
      if (typeof values[name] !== 'string') throw new BadRequestException(`Isian ${name} tidak valid.`);
      const value = values[name].trim();
      if (value.length < min || value.length > max) throw new BadRequestException(`Periksa kembali isian ${name}.`);
      return value;
    };
    const name = field('name',2,100), phone = field('phone',8,22), email = field('email',0,160);
    const interest = field('interest',0,80), request = field('request',1,20), message = field('message',10,2000);
    if (!/^\+?[0-9][0-9 ()-]{7,21}$/.test(phone) || phone.replace(/\D/g,'').length < 8) throw new BadRequestException('Nomor WhatsApp tidak valid.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Alamat email tidak valid.');
    if (!this.content.hasCluster(interest)) throw new BadRequestException('Cluster tidak dikenali.');
    if (!['visit','brochure','general'].includes(request)) throw new BadRequestException('Jenis permintaan tidak valid.');
    if (values.consent !== true) throw new BadRequestException('Persetujuan kebijakan privasi diperlukan.');
    if (values.website && values.website !== '') throw new BadRequestException('Pesan tidak dapat diproses.');
    const id = randomUUID(), now = new Date().toISOString();
    this.database.prepare('INSERT INTO inquiries (id,created_at,name,phone,email,interest,request,message,consent_at) VALUES (?,?,?,?,?,?,?,?,?)').run(id,now,name,phone,email.toLowerCase(),interest,request,message,now);
    return { id, message: 'Pesan Anda sudah diterima.' };
  }
}
