import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';
import { JwtPayload, UserRole } from '@ems/shared';
import { DEMO_PORTAL_COOKIE, DemoPortalService } from '../demo-portal.service';

const readCookie = (req: Request, key: string): string | null => {
  if (req && req.headers && req.headers.cookie) {
    const rawCookies = req.headers.cookie.split(';');
    for (const rawCookie of rawCookies) {
      const [name, val] = rawCookie.split('=');
      if (name && val && name.trim() === key) {
        try {
          return decodeURIComponent(val);
        } catch {
          return val;
        }
      }
    }
  }
  return null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly demoPortals: DemoPortalService,
  ) {
    super({
      jwtFromRequest: (request) => readCookie(request, 'access_token'),
      passReqToCallback: true,
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('JWT_ACCESS_SECRET') ||
        'super-secret-access-token-key-change-in-production',
    });
  }

  async validate(request: Request, payload: JwtPayload) {
    const actor = await this.usersService.findById(payload.sub);
    if (!actor || !actor.is_active) {
      throw new UnauthorizedException('User is inactive or no longer exists');
    }
    const canSwitchDemoPortal = actor.role.role_name === UserRole.ADMINISTRATOR;
    const selection = canSwitchDemoPortal ? readCookie(request, DEMO_PORTAL_COOKIE) : null;
    // Session controls act on the signed-in account rather than the selected demo account.
    const isSessionControl =
      request.method === 'POST' && /^(\/api)?\/auth\/(demo-portal|logout)\/?$/.test(request.path);
    const user =
      selection && !isSessionControl
        ? await this.demoPortals.resolve(actor.user_id, selection)
        : actor;
    return {
      id: user.user_id,
      email: user.email,
      role: user.role.role_name,
      fullName: user.full_name,
      address: user.address,
      phoneNumber: user.phone_number,
      isHead: user.lecturer?.is_head ?? false,
      isDean: user.lecturer?.is_dean ?? false,
      canSwitchDemoPortal,
    };
  }
}
