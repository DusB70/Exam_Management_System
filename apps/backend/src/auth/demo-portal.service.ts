import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@ems/shared';
import { createHmac } from 'node:crypto';
import { UsersService } from '../users/users.service';

export const DEMO_PORTAL_COOKIE = 'demo_portal';
export const DEMO_PORTAL_SECONDS = 7 * 24 * 60 * 60;

const demoAccounts = {
  [UserRole.STUDENT]: 'student@ems.com',
  [UserRole.LECTURER]: 'lecturer@ems.com',
  [UserRole.EXAM_DIVISION_STAFF]: 'staff@ems.com',
};

@Injectable()
export class DemoPortalService {
  private readonly logger = new Logger(DemoPortalService.name);

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  private get signingKey() {
    const accessSecret = this.config.get<string>('JWT_ACCESS_SECRET');
    if (!accessSecret) throw new ForbiddenException('Demo portal switching is unavailable.');
    return createHmac('sha256', accessSecret).update('ems-demo-portal').digest('hex');
  }

  private async findDemoUser(role: UserRole) {
    if (!Object.prototype.hasOwnProperty.call(demoAccounts, role)) {
      throw new ForbiddenException('This portal is unavailable.');
    }
    const email = demoAccounts[role as keyof typeof demoAccounts];
    try {
      const user = await this.users.findByEmail(email);
      if (user.is_active && user.role.role_name === role) return user;
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
    throw new ForbiddenException('This demo account is unavailable.');
  }

  async select(actorId: number, role: UserRole) {
    if (role === UserRole.ADMINISTRATOR) {
      this.logger.log(`Administrator ${actorId} returned to their own portal`);
      return null;
    }
    const target = await this.findDemoUser(role);
    const token = await this.jwt.signAsync(
      { actorId, role, targetId: target.user_id },
      { secret: this.signingKey, algorithm: 'HS256', expiresIn: DEMO_PORTAL_SECONDS },
    );
    this.logger.log(`Administrator ${actorId} selected demo account ${target.user_id} (${role})`);
    return token;
  }

  async resolve(actorId: number, token: string) {
    const selection = await this.jwt
      .verifyAsync<{ actorId: number; role: UserRole; targetId: number }>(token, {
        secret: this.signingKey,
        algorithms: ['HS256'],
      })
      .catch(() => null);
    if (!selection || selection.actorId !== actorId) {
      throw new ForbiddenException('The demo portal session expired. Sign in again to continue.');
    }
    const target = await this.findDemoUser(selection.role);
    if (target.user_id !== selection.targetId) {
      throw new ForbiddenException('This demo account is unavailable.');
    }
    return target;
  }
}
