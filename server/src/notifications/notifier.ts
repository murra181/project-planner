import type { NotificationsConfig } from '@workbench/shared';

export interface AlertDispatchPayload {
  title: string;
  message: string;
  clickUrl?: string;
  tags?: string[];
  itemId?: string;
  priceCents?: number;
  baselineCents?: number | null;
  dropPercent?: number | null;
  verdict?: string;
}

export interface DispatchResult {
  channelsAttempted: string[];
  channelsSucceeded: string[];
  errors: Array<{ channel: string; error: string }>;
}

export class NotificationDispatcher {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async dispatch(
    config: NotificationsConfig,
    payload: AlertDispatchPayload
  ): Promise<DispatchResult> {
    const channelsAttempted: string[] = [];
    const channelsSucceeded: string[] = [];
    const errors: Array<{ channel: string; error: string }> = [];

    if (config.ntfy.enabled && config.ntfy.serverUrl && config.ntfy.topic) {
      channelsAttempted.push('ntfy');
      try {
        const base = config.ntfy.serverUrl.replace(/\/+$/, '');
        const url = `${base}/${encodeURIComponent(config.ntfy.topic)}`;
        const headers: Record<string, string> = {
          Title: payload.title,
          Priority: config.ntfy.priority || 'default',
          Tags: (payload.tags ?? ['moneybag', 'wrench']).join(','),
        };
        if (payload.clickUrl) {
          headers.Click = payload.clickUrl;
        }
        if (config.ntfy.token) {
          headers.Authorization = `Bearer ${config.ntfy.token}`;
        }
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers,
          body: payload.message,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        channelsSucceeded.push('ntfy');
      } catch (err) {
        errors.push({
          channel: 'ntfy',
          error: err instanceof Error ? err.message : 'ntfy failed',
        });
      }
    }

    if (config.pushover.enabled && config.pushover.appToken && config.pushover.userKey) {
      channelsAttempted.push('pushover');
      try {
        const body = new URLSearchParams({
          token: config.pushover.appToken,
          user: config.pushover.userKey,
          title: payload.title,
          message: payload.message,
        });
        if (payload.clickUrl) {
          body.set('url', payload.clickUrl);
          body.set('url_title', 'Open Store Listing');
        }
        const res = await this.fetchImpl('https://api.pushover.net/1/messages.json', {
          method: 'POST',
          body,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        channelsSucceeded.push('pushover');
      } catch (err) {
        errors.push({
          channel: 'pushover',
          error: err instanceof Error ? err.message : 'Pushover failed',
        });
      }
    }

    if (config.gotify.enabled && config.gotify.serverUrl && config.gotify.appToken) {
      channelsAttempted.push('gotify');
      try {
        const base = config.gotify.serverUrl.replace(/\/+$/, '');
        const url = `${base}/message?token=${encodeURIComponent(config.gotify.appToken)}`;
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: payload.title,
            message: payload.clickUrl
              ? `${payload.message}\n${payload.clickUrl}`
              : payload.message,
            priority: config.gotify.priority ?? 5,
          }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        channelsSucceeded.push('gotify');
      } catch (err) {
        errors.push({
          channel: 'gotify',
          error: err instanceof Error ? err.message : 'Gotify failed',
        });
      }
    }

    if (config.webhook.enabled && config.webhook.url) {
      channelsAttempted.push('webhook');
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (config.webhook.secret) {
          headers['X-Workbench-Secret'] = config.webhook.secret;
        }
        const res = await this.fetchImpl(config.webhook.url, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        channelsSucceeded.push('webhook');
      } catch (err) {
        errors.push({
          channel: 'webhook',
          error: err instanceof Error ? err.message : 'Webhook failed',
        });
      }
    }

    return { channelsAttempted, channelsSucceeded, errors };
  }
}
