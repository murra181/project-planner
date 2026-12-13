import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import {
  AppSettingsSchema,
  DEFAULT_APP_SETTINGS,
  type AppSettings,
} from '@workbench/shared';

export class SettingsRepository {
  constructor(private readonly db: DatabaseSync) {}

  private getRaw(key: string): string | null {
    const row = this.db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get(key) as { value_json: string } | undefined;
    return row ? row.value_json : null;
  }

  private setRaw(key: string, value: unknown): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), now);
  }

  private mergeWithDefaults(base: AppSettings, incoming: Record<string, unknown> | null | undefined): AppSettings {
    const src = (incoming && typeof incoming === 'object' ? incoming : {}) as Record<string, any>;
    const notifications = src.notifications ?? {};
    const priceProviders = src.priceProviders ?? {};
    const camelRss = src.camelRss ?? {};

    return AppSettingsSchema.parse({
      saleDetector: { ...base.saleDetector, ...(src.saleDetector ?? {}) },
      scheduler: { ...base.scheduler, ...(src.scheduler ?? {}) },
      notifications: {
        ntfy: { ...base.notifications.ntfy, ...(notifications.ntfy ?? {}) },
        pushover: {
          ...base.notifications.pushover,
          ...(notifications.pushover ?? {}),
        },
        gotify: { ...base.notifications.gotify, ...(notifications.gotify ?? {}) },
        webhook: { ...base.notifications.webhook, ...(notifications.webhook ?? {}) },
      },
      priceProviders: {
        serpapi: {
          ...base.priceProviders.serpapi,
          ...(priceProviders.serpapi ?? {}),
        },
        bestbuy: {
          ...base.priceProviders.bestbuy,
          ...(priceProviders.bestbuy ?? {}),
        },
        customApis: Array.isArray(priceProviders.customApis)
          ? priceProviders.customApis
          : base.priceProviders.customApis,
      },
      camelRss: {
        ...base.camelRss,
        ...camelRss,
        feeds: Array.isArray(camelRss.feeds) ? camelRss.feeds : base.camelRss.feeds,
      },
    });
  }

  getSettings(): AppSettings {
    const raw = this.getRaw('app_settings');
    if (!raw) {
      this.setRaw('app_settings', DEFAULT_APP_SETTINGS);
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return this.mergeWithDefaults(DEFAULT_APP_SETTINGS, parsed);
    } catch {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
  }

  updateSettings(partial: Record<string, unknown>): AppSettings {
    const current = this.getSettings();
    const merged = this.mergeWithDefaults(current, partial);
    this.setRaw('app_settings', merged);
    return merged;
  }

  updateCamelFeedStatus(
    feedId: string,
    status: { lastSyncedAt: string; lastError: string | null; lastMatchedCount: number }
  ): void {
    const current = this.getSettings();
    const nextFeeds = current.camelRss.feeds.map((feed) =>
      feed.id === feedId
        ? {
            ...feed,
            lastSyncedAt: status.lastSyncedAt,
            lastError: status.lastError,
            lastMatchedCount: status.lastMatchedCount,
          }
        : feed
    );
    const updated: AppSettings = {
      ...current,
      camelRss: {
        ...current.camelRss,
        feeds: nextFeeds,
      },
    };
    this.setRaw('app_settings', updated);
  }

  getApiToken(): string {
    const envToken = process.env.WORKBENCH_API_TOKEN?.trim();
    if (envToken) return envToken;

    const existing = this.getRaw('api_token');
    if (existing) {
      try {
        const parsed = JSON.parse(existing);
        if (typeof parsed === 'string' && parsed.length > 0) return parsed;
      } catch {
        // regenerate below
      }
    }
    const token = `wb_${crypto.randomBytes(20).toString('hex')}`;
    this.setRaw('api_token', token);
    return token;
  }

  regenerateApiToken(): string {
    const token = `wb_${crypto.randomBytes(20).toString('hex')}`;
    this.setRaw('api_token', token);
    return token;
  }

  getSessionSecret(): string {
    const existing = this.getRaw('session_secret');
    if (existing) {
      try {
        const parsed = JSON.parse(existing);
        if (typeof parsed === 'string' && parsed.length >= 32) return parsed;
      } catch {
        // ignore
      }
    }
    const secret = crypto.randomBytes(32).toString('hex');
    this.setRaw('session_secret', secret);
    return secret;
  }

  private hashPasscode(passcode: string, salt?: string): string {
    const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(passcode, actualSalt, 32).toString('hex');
    return `${actualSalt}:${derived}`;
  }

  isPasscodeEnabled(): boolean {
    if (process.env.WORKBENCH_PASSCODE?.trim()) return true;
    const raw = this.getRaw('passcode_hash');
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'string' && parsed.includes(':');
    } catch {
      return false;
    }
  }

  verifyPasscode(candidate: string): boolean {
    const envPass = process.env.WORKBENCH_PASSCODE?.trim();
    if (envPass) {
      return candidate === envPass;
    }
    const raw = this.getRaw('passcode_hash');
    if (!raw) return true;
    try {
      const stored = JSON.parse(raw) as string;
      const [salt, expectedHex] = stored.split(':');
      if (!salt || !expectedHex) return false;
      const actualHex = crypto.scryptSync(candidate, salt, 32).toString('hex');
      return crypto.timingSafeEqual(
        Buffer.from(actualHex, 'hex'),
        Buffer.from(expectedHex, 'hex')
      );
    } catch {
      return false;
    }
  }

  setPasscode(newPasscode: string | null): void {
    if (!newPasscode || newPasscode.trim() === '') {
      this.db.prepare('DELETE FROM app_settings WHERE key = ?').run('passcode_hash');
      return;
    }
    const hashed = this.hashPasscode(newPasscode.trim());
    this.setRaw('passcode_hash', hashed);
  }
}
