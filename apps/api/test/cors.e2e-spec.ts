import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';

describe('CORS (e2e)', () => {
  let app: INestApplication;

  afterEach(async () => {
    if (app) await app.close();
    delete process.env.WEB_ORIGIN;
  });

  it('allows the origin(s) listed in WEB_ORIGIN', async () => {
    process.env.WEB_ORIGIN = 'https://proof-os.example.com,https://staging.example.com';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const res = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'https://staging.example.com');

    expect(res.headers['access-control-allow-origin']).toBe('https://staging.example.com');
  });

  it('defaults to http://localhost:3000 when WEB_ORIGIN is unset', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const res = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'http://localhost:3000');

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });
});
