import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  Header,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import {
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  SelectDemoPortalDto,
} from './dtos/auth.dto';
import { Public } from './decorators/public.decorator';
import { GetUser } from './decorators/get-user.decorator';
import { JwtRefreshGuard } from './guards/jwt-refresh.guard';
import { SessionCheckGuard } from './guards/session-check.guard';
import { UserRole } from '@ems/shared';
import { Roles } from './decorators/roles.decorator';
import { DEMO_PORTAL_COOKIE, DEMO_PORTAL_SECONDS, DemoPortalService } from './demo-portal.service';

const demoCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly demoPortals: DemoPortalService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() loginDto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.login(loginDto);
    res.clearCookie(DEMO_PORTAL_COOKIE, demoCookieOptions);

    // Set secure cookies
    res.cookie('access_token', result.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 15 * 60 * 1000, // 15 mins
    });

    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    return {
      success: true,
      message: 'Login successful',
      user: {
        ...result.user,
        canSwitchDemoPortal: result.user.role === UserRole.ADMINISTRATOR,
      },
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @GetUser('id') userId: number,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Extract token to revoke in DB
    let refreshToken = '';
    if (req && req.headers && req.headers.cookie) {
      const rawCookies = req.headers.cookie.split(';');
      for (const rawCookie of rawCookies) {
        const [name, val] = rawCookie.split('=');
        if (name && val && name.trim() === 'refresh_token') {
          refreshToken = decodeURIComponent(val);
          break;
        }
      }
    }

    if (refreshToken) {
      await this.authService.logout(userId, refreshToken);
    }

    // Clear cookies
    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/' });
    res.clearCookie(DEMO_PORTAL_COOKIE, demoCookieOptions);

    return {
      success: true,
      message: 'Logged out successfully',
    };
  }

  @Public()
  @UseGuards(JwtRefreshGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@GetUser() userPayload: any, @Res({ passthrough: true }) res: Response) {
    const { sub, email, role, fullName, refreshToken } = userPayload;

    const result = await this.authService.refreshTokens(
      sub,
      email,
      role as UserRole,
      fullName,
      refreshToken,
    );

    // Set new rotated cookies
    res.cookie('access_token', result.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 15 * 60 * 1000, // 15 mins
    });

    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    return {
      success: true,
      message: 'Tokens refreshed successfully',
    };
  }

  @Roles(UserRole.ADMINISTRATOR)
  @Post('demo-portal')
  @HttpCode(HttpStatus.OK)
  async selectDemoPortal(
    @GetUser('id') actorId: number,
    @Body() dto: SelectDemoPortalDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = await this.demoPortals.select(actorId, dto.role);
    if (token) {
      res.cookie(DEMO_PORTAL_COOKIE, token, {
        ...demoCookieOptions,
        maxAge: DEMO_PORTAL_SECONDS * 1000,
      });
    } else {
      res.clearCookie(DEMO_PORTAL_COOKIE, demoCookieOptions);
    }
    return { success: true };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return this.authService.forgotPassword(forgotPasswordDto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.authService.resetPassword(resetPasswordDto);
  }

  @Public()
  @UseGuards(SessionCheckGuard)
  @Header('Cache-Control', 'no-store')
  @Get('me')
  async getMe(@GetUser() user: any) {
    return {
      success: true,
      user: user ?? null,
    };
  }
}
