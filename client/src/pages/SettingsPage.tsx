import { useEffect, useState } from 'react';
import {
  Bell,
  Shield,
  Sliders,
  Send,
  RefreshCw,
  Copy,
  Check,
  Download,
} from 'lucide-react';
import type { AppSettings } from '@workbench/shared';
import { api } from '../api/client';

interface SettingsPageProps {
  onRefreshAll: () => void;
}

export function SettingsPage({ onRefreshAll }: SettingsPageProps) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [apiToken, setApiToken] = useState('');
  const [passcodeEnabled, setPasscodeEnabled] = useState(false);
  const [playwrightEnabled, setPlaywrightEnabled] = useState(false);
  const [newPasscode, setNewPasscode] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    const res = await api.getSettings();
    setSettings(res.settings);
    setApiToken(res.apiToken);
    setPasscodeEnabled(res.passcodeEnabled);
    setPlaywrightEnabled(res.playwrightEnabled);
  };

  useEffect(() => {
    void load();
  }, []);

  if (!settings) {
    return <div className="p-8 text-sm text-slate-400">Loading settings...</div>;
  }

  const handleSave = async () => {
    const res = await api.updateSettings(settings);
    setSettings(res.settings);
    setStatusMsg('Settings saved.');
    onRefreshAll();
  };

  const handleTestNotify = async () => {
    await api.updateSettings(settings);
    const res = await api.testNotifications();
    if (res.channelsAttempted.length === 0) {
      setStatusMsg('Enable at least one notification provider (ntfy, Pushover, Gotify, or Webhook) first.');
    } else if (res.errors.length > 0) {
      setStatusMsg(
        `Sent: [${res.channelsSucceeded.join(', ')}] · Errors: ${res.errors
          .map((e) => `${e.channel}: ${e.error}`)
          .join('; ')}`
      );
    } else {
      setStatusMsg(`Test notification delivered to: ${res.channelsSucceeded.join(', ')}`);
    }
  };

  const handleCopyToken = async () => {
    await navigator.clipboard.writeText(apiToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Settings</h1>
          <p className="text-sm text-slate-400">
            Configure Real Sale thresholds, push notifications, Antigravity skill token,
            and household passcode lock.
          </p>
        </div>
        <a
          href={api.getBackupUrl()}
          download="workbench-backup.json"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <Download className="h-4 w-4 text-sky-400" /> Export Full Backup JSON
        </a>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-200">
          {statusMsg}
        </div>
      )}

      {/* Real Sale Algorithm */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <Sliders className="h-4 w-4 text-sky-400" />
          Anti-Fake-Sale Thresholds &amp; Scheduler
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-slate-300">
            Rolling Window (days)
            <input
              type="number"
              value={settings.saleDetector.windowDays}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  saleDetector: {
                    ...settings.saleDetector,
                    windowDays: Number(e.target.value) || 90,
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="text-xs text-slate-300">
            Min Drop Below Median (%)
            <input
              type="number"
              value={settings.saleDetector.minDropPercent}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  saleDetector: {
                    ...settings.saleDetector,
                    minDropPercent: Number(e.target.value) || 15,
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="text-xs text-slate-300">
            Alert Cooldown (days)
            <input
              type="number"
              value={settings.saleDetector.alertCooldownDays}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  saleDetector: {
                    ...settings.saleDetector,
                    alertCooldownDays: Number(e.target.value) || 7,
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="text-xs text-slate-300">
            Min Sample Days
            <input
              type="number"
              value={settings.saleDetector.minSamples}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  saleDetector: {
                    ...settings.saleDetector,
                    minSamples: Number(e.target.value) || 7,
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="text-xs text-slate-300">
            Poll Interval (hours)
            <input
              type="number"
              value={settings.scheduler.checkIntervalHours}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  scheduler: {
                    ...settings.scheduler,
                    checkIntervalHours: Number(e.target.value) || 12,
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="flex items-center gap-2 pt-5 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={settings.scheduler.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  scheduler: { ...settings.scheduler, enabled: e.target.checked },
                })
              }
              className="h-4 w-4 rounded border-slate-700 bg-slate-950"
            />
            Enable background polling (unowned items only)
          </label>
        </div>
        <p className="text-xs text-slate-400">
          Optional headless browser fallback (Playwright):{' '}
          <span className="font-semibold text-slate-200">
            {playwrightEnabled ? 'Enabled' : 'Disabled (set ENABLE_PLAYWRIGHT=true)'}
          </span>
        </p>
      </section>

      {/* Push Notifications */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Bell className="h-4 w-4 text-emerald-400" />
            Push Notifications (ntfy / Pushover / Gotify)
          </h2>
          <button
            onClick={handleTestNotify}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            <Send className="h-3.5 w-3.5" /> Send Test Notification
          </button>
        </div>

        {/* ntfy */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-white">
            <input
              type="checkbox"
              checked={settings.notifications.ntfy.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    ntfy: { ...settings.notifications.ntfy, enabled: e.target.checked },
                  },
                })
              }
            />
            ntfy (Self-hosted or ntfy.sh)
          </label>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="url"
              value={settings.notifications.ntfy.serverUrl}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    ntfy: { ...settings.notifications.ntfy, serverUrl: e.target.value },
                  },
                })
              }
              placeholder="https://ntfy.sh"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={settings.notifications.ntfy.topic}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    ntfy: { ...settings.notifications.ntfy, topic: e.target.value },
                  },
                })
              }
              placeholder="Topic name"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="password"
              value={settings.notifications.ntfy.token}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    ntfy: { ...settings.notifications.ntfy, token: e.target.value },
                  },
                })
              }
              placeholder="Bearer token (optional)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        {/* Pushover */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-white">
            <input
              type="checkbox"
              checked={settings.notifications.pushover.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    pushover: {
                      ...settings.notifications.pushover,
                      enabled: e.target.checked,
                    },
                  },
                })
              }
            />
            Pushover
          </label>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="password"
              value={settings.notifications.pushover.appToken}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    pushover: {
                      ...settings.notifications.pushover,
                      appToken: e.target.value,
                    },
                  },
                })
              }
              placeholder="Application API Token"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="password"
              value={settings.notifications.pushover.userKey}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    pushover: {
                      ...settings.notifications.pushover,
                      userKey: e.target.value,
                    },
                  },
                })
              }
              placeholder="User Key"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        {/* Gotify */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-white">
            <input
              type="checkbox"
              checked={settings.notifications.gotify.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    gotify: { ...settings.notifications.gotify, enabled: e.target.checked },
                  },
                })
              }
            />
            Gotify
          </label>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="url"
              value={settings.notifications.gotify.serverUrl}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    gotify: {
                      ...settings.notifications.gotify,
                      serverUrl: e.target.value,
                    },
                  },
                })
              }
              placeholder="https://gotify.local"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="password"
              value={settings.notifications.gotify.appToken}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...settings.notifications,
                    gotify: {
                      ...settings.notifications.gotify,
                      appToken: e.target.value,
                    },
                  },
                })
              }
              placeholder="Gotify App Token"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <button
          onClick={handleSave}
          className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          Save Settings
        </button>
      </section>

      {/* Antigravity Skill & Security */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <Shield className="h-4 w-4 text-sky-400" />
          Antigravity Skill API Token &amp; Household Passcode
        </h2>

        <div className="space-y-2">
          <div className="text-xs text-slate-300">
            API Token (used by <code className="text-sky-300">.agents/skills/project-planner/scripts/sync-plan.mjs</code> when passcode lock is enabled):
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-sky-300">
              {apiToken}
            </code>
            <button
              onClick={handleCopyToken}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              onClick={async () => {
                const res = await api.regenerateApiToken();
                setApiToken(res.apiToken);
                setStatusMsg('Regenerated API token.');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Rotate
            </button>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-2">
          <div className="text-xs text-slate-300">
            Household Passcode Lock:{' '}
            <span className="font-semibold text-white">
              {passcodeEnabled ? 'Enabled' : 'Disabled (Open on LAN/VPN)'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              placeholder="New passcode (leave empty to disable)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <button
              onClick={async () => {
                const res = await api.setPasscode(newPasscode.trim() || null);
                setPasscodeEnabled(res.passcodeEnabled);
                setNewPasscode('');
                setStatusMsg(
                  res.passcodeEnabled
                    ? 'Household passcode enabled.'
                    : 'Passcode lock disabled.'
                );
              }}
              className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Update Passcode
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
