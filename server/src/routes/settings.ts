import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { handleZodOrError, type AppContext } from './helpers.js';

export const SESSION_COOKIE_NAME = 'wb_session';

export function signSessionToken(secret: string): string {
  const payload = `wb-auth:${Date.now()}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined, secret: string): boolean {
  if (!token) return false;
  const lastDot = token.lastIndexOf('.');
  if (lastDot <= 0) return false;
  const payload = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
}

export function registerSettingsRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/auth/status', async (req) => {
    const passcodeEnabled = ctx.settingsRepo.isPasscodeEnabled();
    if (!passcodeEnabled) {
      return { passcodeEnabled: false, authenticated: true };
    }
    const secret = ctx.settingsRepo.getSessionSecret();
    const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
    const authenticated = verifySessionToken(cookieToken, secret);
    return { passcodeEnabled: true, authenticated };
  });

  app.post('/api/auth/login', async (req, reply) => {
    const body = (req.body ?? {}) as { passcode?: string };
    const passcode = String(body.passcode ?? '');
    if (!ctx.settingsRepo.verifyPasscode(passcode)) {
      return reply.code(401).send({ error: 'Invalid passcode' });
    }
    const secret = ctx.settingsRepo.getSessionSecret();
    const token = signSessionToken(secret);
    reply.setCookie(SESSION_COOKIE_NAME, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
    });
    return { authenticated: true };
  });

  app.post('/api/auth/logout', async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { authenticated: false };
  });

  app.post('/api/auth/passcode', async (req, reply) => {
    if (process.env.WORKBENCH_PASSCODE?.trim()) {
      return reply.code(400).send({
        error: 'Passcode is controlled by WORKBENCH_PASSCODE environment variable.',
      });
    }
    const body = (req.body ?? {}) as { passcode?: string | null };
    ctx.settingsRepo.setPasscode(body.passcode ?? null);
    if (!body.passcode) {
      reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    } else {
      const secret = ctx.settingsRepo.getSessionSecret();
      reply.setCookie(SESSION_COOKIE_NAME, signSessionToken(secret), {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return { passcodeEnabled: ctx.settingsRepo.isPasscodeEnabled() };
  });

  app.get('/api/settings', async () => {
    return {
      settings: ctx.settingsRepo.getSettings(),
      apiToken: ctx.settingsRepo.getApiToken(),
      passcodeEnabled: ctx.settingsRepo.isPasscodeEnabled(),
      playwrightEnabled: process.env.ENABLE_PLAYWRIGHT === 'true',
    };
  });

  app.patch('/api/settings', async (req, reply) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return reply.code(400).send({ error: 'Expected JSON object for settings update' });
      }
      const updated = ctx.settingsRepo.updateSettings(body as Record<string, unknown>);
      return { settings: updated };
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.post('/api/settings/api-token/regenerate', async () => {
    const apiToken = ctx.settingsRepo.regenerateApiToken();
    return { apiToken };
  });

  app.post('/api/settings/notifications/test', async () => {
    const settings = ctx.settingsRepo.getSettings();
    const res = await ctx.notifier.dispatch(settings.notifications, {
      title: 'Workbench Test Notification',
      message:
        'Your Workbench real-sale alert channel is configured and working!',
      tags: ['white_check_mark', 'wrench'],
      verdict: 'test',
    });
    return res;
  });
}
