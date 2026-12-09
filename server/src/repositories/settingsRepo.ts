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

  getSettings(): AppSettings {
    const raw = this.getRaw('app_settings');
    if (!raw) {
      this.setRaw('app_settings', DEFAULT_APP_SETTINGS);
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
    try {
      const parsed = JSON.parse(raw);
      return AppSettingsSchema.parse({
        saleDetector: { ...DEFAULT_APP_SETTINGS.saleDetector, ...parsed?.saleDetector },
        scheduler: { ...DEFAULT_APP_SETTINGS.scheduler, ...parsed?.scheduler },
        notifications: {
          ntfy: { ...DEFAULT_APP_SETTINGS.notifications.ntfy, ...parsed?.notifications?.ntfy },
          pushover: {
            ...DEFAULT_APP_SETTINGS.notifications.pushover,
            ...parsed?.notifications?.pushover,
          },
          gotify: { ...DEFAULT_APP_SETTINGS.notifications.gotify, ...parsed?.notifications?.gotify },
          webhook: { ...DEFAULT_APP_SETTINGS.notifications.webhook, ...parsed?.notifications?.webhook },
        },
      });
    } catch {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const merged: AppSettings = AppSettingsSchema.parse({
      saleDetector: { ...current.saleDetector, ...partial.saleDetector },
      scheduler: { ...current.scheduler, ...partial.scheduler },
      notifications: {
        ntfy: { ...current.notifications.ntfy, ...partial.notifications?.ntfy },
        pushover: { ...current.notifications.pushover, ...partial.notifications?.pushover },
        gotify: { ...current.notifications.gotify, ...partial.notifications?.gotify },
        webhook: { ...current.notifications.webhook, ...partial.notifications?.webhook },
      },
    });
    this.setRaw('app_settings', merged);
    return merged;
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
