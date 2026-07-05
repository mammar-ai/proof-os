import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as jwt from 'jsonwebtoken';
import { AppModule } from '../src/app.module';

describe('UsersController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects requests with no token', () => {
    return request(app.getHttpServer()).get('/users/me').expect(401);
  });

  it('returns the authenticated user for a valid Supabase-shaped token', () => {
    const token = jwt.sign(
      { sub: 'e2e-user-id', email: 'e2e@example.com', role: 'authenticated' },
      process.env.SUPABASE_JWT_SECRET!,
    );

    return request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect({ id: 'e2e-user-id', email: 'e2e@example.com', role: 'authenticated' });
  });
});
