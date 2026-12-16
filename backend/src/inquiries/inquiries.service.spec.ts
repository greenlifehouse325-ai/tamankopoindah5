import { ConfigService } from '@nestjs/config';
import { mkdtempSync, unlinkSync, rmdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ContentService } from '../content/content.service.js';
import { InquiriesService } from './inquiries.service.js';

describe('Inquiry persistence', () => {
  it('preserves the contact request after reopening its database file', () => {
    const folder=mkdtempSync(join(tmpdir(),'tki-inquiry-test-'));
    const file=join(folder,'inquiries.sqlite');
    const service=new InquiriesService(new ConfigService({INQUIRIES_DATABASE_FILE:file}),new ContentService());
    let reader: DatabaseSync | undefined;
    try {
      const receipt=service.create({name:'Pengunjung Uji',phone:'081234567890',email:'test@example.com',interest:'gardenville',request:'visit',message:'Ingin berkunjung ke rumah contoh.',consent:true,website:''});
      service.onModuleDestroy();
      reader=new DatabaseSync(file,{readOnly:true});
      const saved=reader.prepare('SELECT name, interest FROM inquiries WHERE id = ?').get(receipt.id);
      expect(saved?.name).toBe('Pengunjung Uji');
      expect(saved?.interest).toBe('gardenville');
    } finally {
      reader?.close();
      for (const suffix of ['', '-wal', '-shm']) {
        if (existsSync(file + suffix)) unlinkSync(file + suffix);
      }
      rmdirSync(folder);
    }
  });
});
