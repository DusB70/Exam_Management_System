import { INestApplication, ValidationPipe } from '@nestjs/common';
import { UserRole } from '@ems/shared';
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
import { DemoPortalService } from './demo-portal.service';
import { RolesGuard } from './guards/roles.guard';

describe('AuthController session check', () => {
  const secret = 'session-check-test-secret';
  const user = {
    user_id: 1,
    email: 'student@example.com',
    full_name: 'Test Student',
    is_active: true,
    role: { role_name: 'Student' },
  };
  const administrator = {
    ...user,
    user_id: 2,
    email: 'admin@example.com',
    role: { role_name: UserRole.ADMINISTRATOR },
  };
  const lecturer = {
    ...user,
    user_id: 3,
    email: 'lecturer@ems.com',
    role: { role_name: UserRole.LECTURER },
  };
  const accounts = [user, administrator, lecturer];
  const accessCookie = (id: number) =>
    `access_token=${new JwtService({ secret }).sign({ sub: id })}`;
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        JwtStrategy,
        DemoPortalService,
        JwtService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: ConfigService, useValue: { get: () => secret } },
        {
          provide: UsersService,
          useValue: {
            findById: async (id: number) => accounts.find((account) => account.user_id === id),
            findByEmail: async (email: string) =>
              accounts.find((account) => account.email === email),
          },
        },
        { provide: AuthService, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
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

  it('requires an Administrator to select a demo portal', async () => {
    await request(app.getHttpServer())
      .post('/auth/demo-portal')
      .send({ role: UserRole.LECTURER })
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/demo-portal')
      .set('Cookie', accessCookie(user.user_id))
      .send({ role: UserRole.LECTURER })
      .expect(403);
  });

  it('uses the Lecturer demo identity and returns to the original Administrator', async () => {
    const adminCookie = accessCookie(administrator.user_id);
    const selected = await request(app.getHttpServer())
      .post('/auth/demo-portal')
      .set('Cookie', adminCookie)
      .send({ role: UserRole.LECTURER })
      .expect(200);
    const selection = selected.get('Set-Cookie')?.[0].split(';')[0];
    expect(selection).toMatch(/^demo_portal=/);
    const cookies = [adminCookie, selection!];
    const session = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookies)
      .expect(200);
    expect(session.body.user).toMatchObject({ id: lecturer.user_id, role: UserRole.LECTURER });
    const returned = await request(app.getHttpServer())
      .post('/auth/demo-portal')
      .set('Cookie', cookies)
      .send({ role: UserRole.ADMINISTRATOR })
      .expect(200);
    expect(returned.get('Set-Cookie')?.[0]).toMatch(/^demo_portal=;/);
    const restored = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', adminCookie)
      .expect(200);
    expect(restored.body.user).toMatchObject({
      id: administrator.user_id,
      role: UserRole.ADMINISTRATOR,
    });
  });

  it('rejects a forged demo selection while keeping return available', async () => {
    const cookies = [accessCookie(administrator.user_id), 'demo_portal=forged'];
    await request(app.getHttpServer()).get('/auth/me').set('Cookie', cookies).expect(403);
    await request(app.getHttpServer())
      .post('/auth/demo-portal')
      .set('Cookie', cookies)
      .send({ role: UserRole.ADMINISTRATOR })
      .expect(200);
  });
});
