import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/config/configure-app.js';

process.env.INQUIRIES_DATABASE_FILE = ':memory:';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('serves the health endpoint with the configured API prefix', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok', service: 'taman-kopo-indah-api', check: 'liveness' });
  });

  it('allows requests from the local Astro origin', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .set('Origin', 'http://localhost:4321')
      .expect('Access-Control-Allow-Origin', 'http://localhost:4321')
      .expect(200);
  });

  it('does not grant CORS access to an unrelated origin', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/health')
      .set('Origin', 'https://unrelated.example')
      .expect(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('filters commercial clusters and exposes valid unit details', async () => {
    const response = await request(app.getHttpServer()).get('/api/clusters?category=commercial').expect(200);
    expect(response.body).toHaveLength(1);
    expect(response.body.every((item: {category:string}) => item.category === 'commercial')).toBe(true);
    const unit = await request(app.getHttpServer()).get('/api/clusters/gardenville/units/elara').expect(200);
    expect(unit.body.unit.name).toBe('Elara');
  });

  it('returns 404 for unknown content', async () => {
    await request(app.getHttpServer()).get('/api/clusters/not-a-cluster').expect(404);
    await request(app.getHttpServer()).get('/api/articles/not-an-article').expect(404);
  });

  const inquiry = {name:'Pengunjung Uji',phone:'081234567890',email:'test@example.com',interest:'gardenville',request:'visit',message:'Saya ingin menjadwalkan kunjungan rumah contoh.',consent:true,website:''};
  it('accepts an inquiry and keeps the receipt free of personal data', async () => {
    const result = await request(app.getHttpServer()).post('/api/inquiries').send(inquiry).expect(201).expect('Cache-Control','no-store');
    expect(result.body.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(result.body.phone).toBeUndefined();
    await request(app.getHttpServer()).get('/api/inquiries').expect(404);
  });

  it('rejects missing consent and invalid phone numbers', async () => {
    await request(app.getHttpServer()).post('/api/inquiries').send({...inquiry,consent:false}).expect(400);
    await request(app.getHttpServer()).post('/api/inquiries').send({...inquiry,phone:'invalid'}).expect(400);
  });

  it('rejects unknown clusters and honeypot submissions', async () => {
    await request(app.getHttpServer()).post('/api/inquiries').send({...inquiry,interest:'unknown'}).expect(400);
    await request(app.getHttpServer()).post('/api/inquiries').send({...inquiry,website:'https://spam.example'}).expect(400);
  });

  it('limits repeated inquiry submissions', async () => {
    for (let i=0;i<5;i++) await request(app.getHttpServer()).post('/api/inquiries').send(inquiry).expect(201);
    await request(app.getHttpServer()).post('/api/inquiries').send(inquiry).expect(429);
  });

  afterEach(async () => {
    await app.close();
  });
});
