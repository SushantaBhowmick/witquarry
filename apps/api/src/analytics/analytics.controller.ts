import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, OriginOnly, Public, type AuthRequest, type AuthState } from '../auth/auth-state.js';
import { ACCESS_COOKIE, readCookie } from '../auth/cookies.js';
import { authError, unauthorized } from '../auth/http.js';
import { RateLimitService } from '../auth/rate-limit.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { AnalyticsService } from './analytics.service.js';
import { IngestAnalyticsEventDto, IngestSearchDemandDto, UpdateAnalyticsPreferenceDto } from './dto.js';
import { SearchDemandService } from './search-demand.service.js';

const VISITOR_COOKIE = 'wq_aid';
const SESSION_COOKIE = 'wq_asid';
const INGEST_LIMIT_PER_MIN = 120;

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isOriginAllowed(req: AuthRequest, allowedOrigin: string): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  return origin === allowedOrigin;
}

@ApiTags('Analytics')
@Controller()
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly demand: SearchDemandService,
    private readonly rateLimit: RateLimitService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @OriginOnly()
  @Post('analytics/events')
  @HttpCode(202)
  @ApiOperation({ summary: 'Ingest a consented first-party public analytics event' })
  async ingest(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() body: IngestAnalyticsEventDto,
  ) {
    if (!isOriginAllowed(req, this.config.webOrigin)) {
      throw authError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed');
    }

    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    this.rateLimit.consume('analytics-ingest', ip, INGEST_LIMIT_PER_MIN, 60);

    const cookies = parseCookies(req.headers.cookie);
    // Public routes ignore a stale access cookie. A signed-in reader whose access
    // token expired must refresh rather than be counted as anonymous.
    if (readCookie(req, ACCESS_COOKIE) && !req.auth) {
      throw unauthorized();
    }
    const ownHost = new URL(this.config.webOrigin).hostname;
    const trustProxyGeo = process.env.ANALYTICS_TRUST_PROXY_GEO === 'true';

    const result = await this.analytics.ingestEvent(body, {
      visitorId: cookies[VISITOR_COOKIE],
      sessionKey: cookies[SESSION_COOKIE],
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      headers: req.headers,
      ownHost,
      authenticatedUserId: req.auth?.userId,
      trustProxyGeo,
    });

    const secure = this.config.nodeEnv === 'production';
    if (result.accepted && result.visitorId && result.sessionKey) {
      res.cookie(VISITOR_COOKIE, result.visitorId, {
        httpOnly: true,
        secure,
        sameSite: 'lax',
        path: '/api/v1/analytics',
        maxAge: 365 * 24 * 60 * 60 * 1000,
      });
      res.cookie(SESSION_COOKIE, result.sessionKey, {
        httpOnly: true,
        secure,
        sameSite: 'lax',
        path: '/api/v1/analytics',
        maxAge: 30 * 60 * 1000,
      });
    }

    return { accepted: result.accepted, reason: result.reason };
  }

  @Public()
  @OriginOnly()
  @Post('analytics/search')
  @HttpCode(202)
  @ApiOperation({ summary: 'Record a consented, receipt-backed intentional search' })
  async ingestSearch(@Req() req: AuthRequest, @Body() body: IngestSearchDemandDto) {
    if (!isOriginAllowed(req, this.config.webOrigin)) {
      throw authError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed');
    }

    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    this.rateLimit.consume('analytics-search', ip, INGEST_LIMIT_PER_MIN, 60);

    if (readCookie(req, ACCESS_COOKIE) && !req.auth) {
      throw unauthorized();
    }

    let analyticsEnabled: boolean | undefined;
    if (req.auth?.userId) {
      analyticsEnabled = (await this.analytics.getPreference(req.auth.userId)).analyticsEnabled;
    }

    return this.demand.ingest(body, {
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      authenticatedUserId: req.auth?.userId,
      analyticsEnabled,
    });
  }

  @Get('me/analytics-preference')
  @ApiOperation({ summary: 'Read current user analytics consent preference' })
  getPreference(@CurrentUser() user: AuthState) {
    return this.analytics.getPreference(user.userId);
  }

  @Patch('me/analytics-preference')
  @ApiOperation({ summary: 'Update current user analytics consent preference' })
  updatePreference(
    @CurrentUser() user: AuthState,
    @Body() body: UpdateAnalyticsPreferenceDto,
  ) {
    return this.analytics.updatePreference(user.userId, body.analyticsEnabled);
  }
}
