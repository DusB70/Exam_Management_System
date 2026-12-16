import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';

@Injectable()
export class SessionCheckGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    const { headers } = context.switchToHttp().getRequest<Request>();
    const hasSessionCookie = headers.cookie
      ?.split(';')
      .some((cookie) => /^(access_token|refresh_token)=/.test(cookie.trimStart()));

    // With a session cookie, a 401 prompts the frontend to refresh the access token.
    return hasSessionCookie ? super.canActivate(context) : true;
  }
}
