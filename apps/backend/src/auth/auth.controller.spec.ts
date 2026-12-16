import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { UsersService } from '../users/users.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtStrategy } from './strategies/jwt.strategy';

describe('AuthController session check', () => {
  const secret = 'session-check-test-secret';
  const user = {
    user_id: 1,
    email: 'student@example.com',
    full_name: 'Test Student',
    is_active: true,
    role: { role_name: 'Student' },
  };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: ConfigService, useValue: { get: () => secret } },
        { provide: UsersService, useValue: { findById: async () => user } },
        { provide: AuthService, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns a signed-out session for a guest', async () => {
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', 'theme=light')
      .expect('Cache-Control', 'no-store')
      .expect(200, { success: true, user: null });
  });

  it('restores a session with a valid access token', async () => {
    const token = new JwtService({ secret }).sign({ sub: user.user_id });
    const response = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `access_token=${token}`)
      .expect(200);

    expect(response.body.user).toMatchObject({ id: user.user_id, email: user.email });
  });

  it.each(['access_token=invalid', 'refresh_token=eligible-for-refresh'])(
    'returns 401 for a session requiring refresh (%s)',
    async (cookie) => {
      await request(app.getHttpServer()).get('/auth/me').set('Cookie', cookie).expect(401);
    },
  );

  it('requires authentication on logout', async () => {
    await request(app.getHttpServer()).post('/auth/logout').expect(401);
  });
});
