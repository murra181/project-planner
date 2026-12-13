import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Shield,
  Sliders,
  Send,
  RefreshCw,
  Copy,
  Check,
  Download,
  Plug,
  Rss,
  Bookmark,
  Plus,
  Trash2,
} from 'lucide-react';
import type { AppSettings, CustomApiProvider, RetailerType } from '@workbench/shared';
import { retailerDisplayName } from '@workbench/shared';
import { api, type CamelRssSyncResult } from '../api/client';

const API_RETAILER_OPTIONS: RetailerType[] = [
  'home_depot',
  'lowes',
  'amazon',
  'best_buy',
  'walmart' as never,
].filter((r): r is RetailerType => r !== ('walmart' as never));

const ALL_SELECTABLE_RETAILERS: RetailerType[] = [
  'home_depot',
  'lowes',
  'amazon',
  'best_buy',
  'micro_center',
  'mouser',
  'digikey',
  'bh_photo',
  'newegg',
  'generic',
];
void API_RETAILER_OPTIONS;

function buildBookmarkletCode(baseUrl: string, apiToken: string, includeToken: boolean): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const tokenLiteral = includeToken ? apiToken : '';
  const fnBody = `
(function(){
  var B=${JSON.stringify(cleanBase)};
  var T=${JSON.stringify(tokenLiteral)};
  var U=location.href;
  var P=null,L=null,S=true,N=document.title||'';
  function num(v){
    if(v==null)return null;
    var m=String(v).replace(/,/g,'').match(/(\\d+(?:\\.\\d{1,2})?)/);
    if(!m)return null;
    var n=parseFloat(m[1]);
    return (isFinite(n)&&n>0&&n<500000)?n:null;
  }
  try{
    var scripts=document.querySelectorAll('script[type="application/ld+json"]');
    for(var i=0;i<scripts.length&&!P;i++){
      var d=JSON.parse(scripts[i].textContent||'null');
      var arr=Array.isArray(d)?d:(d&&d['@graph']?d['@graph']:[d]);
      for(var j=0;j<arr.length&&!P;j++){
        var o=arr[j];if(!o)continue;
        var ofr=o.offers||(String(o['@type']||'').toLowerCase().indexOf('offer')>=0?o:null);
        var list=Array.isArray(ofr)?ofr:(ofr?[ofr]:[]);
        for(var k=0;k<list.length;k++){
          var c=num(list[k]&&(list[k].price||list[k].lowPrice));
          if(c){P=c;var h=num(list[k].highPrice);if(h&&h>c)L=h;if(String(list[k].availability||'').toLowerCase().indexOf('outofstock')>=0)S=false;break;}
        }
      }
    }
  }catch(e){}
  if(!P){
    var m=document.querySelector('meta[property="product:price:amount"],meta[property="og:price:amount"],meta[itemprop="price"]');
    if(m)P=num(m.getAttribute('content'));
  }
  if(!P){
    var sels=['[data-testid="price-value"]','.price-format__large-price','#corePrice_feature_div .a-price .a-offscreen','.a-price .a-offscreen','.priceView-customer-price span','[data-selector="splp-prd-act-$"]','.main-price','[itemprop="price"]'];
    for(var s=0;s<sels.length&&!P;s++){
      var el=document.querySelector(sels[s]);
      if(el)P=num(el.getAttribute('content')||el.textContent);
    }
  }
  if(!P){
    var entered=prompt('Could not auto-detect price on this page. Enter current price (e.g. 49.99):');
    P=num(entered);
  }
  if(!P){alert('Cancelled: no valid price found.');return;}
  var payload={url:U,price:P,listPrice:L,inStock:S,title:N.slice(0,240)};
  function openFallback(){
    window.open(B+'/?clip='+encodeURIComponent(JSON.stringify(payload)),'_blank');
  }
  function toast(msg,ok){
    var t=document.createElement('div');
    t.textContent=msg;
    t.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;padding:12px 16px;border-radius:10px;font:600 13px/1.4 system-ui,sans-serif;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.35);background:'+(ok?'#059669':'#0284c7');
    document.body.appendChild(t);
    setTimeout(function(){t.remove();},4500);
  }
  if(location.protocol==='https:'&&B.indexOf('http://')===0){openFallback();return;}
  var hdr={'Content-Type':'application/json'};
  if(T)hdr['X-Workbench-Token']=T;
  fetch(B+'/api/pricing/clip',{method:'POST',headers:hdr,credentials:'include',body:JSON.stringify(payload)})
    .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();})
    .then(function(res){
      if(res&&res.matched){
        var first=res.results&&res.results[0];
        toast('Workbench saved $'+P.toFixed(2)+(first?' ('+first.itemName+': '+first.evaluation.verdict+')':''),true);
      }else{
        toast('Price captured — opening Workbench to attach listing...',false);
        openFallback();
      }
    })
    .catch(function(){openFallback();});
})();`.replace(/\s*\n\s*/g, '');
  return `javascript:${fnBody}`;
}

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

  // Camel RSS feed add form
  const [newFeedName, setNewFeedName] = useState('');
  const [newFeedUrl, setNewFeedUrl] = useState('');
  const [syncingRss, setSyncingRss] = useState(false);
  const [rssSummary, setRssSummary] = useState<CamelRssSyncResult | null>(null);

  // Custom API add form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customRetailers, setCustomRetailers] = useState('amazon');
  const [customUrlTemplate, setCustomUrlTemplate] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [customHeadersText, setCustomHeadersText] = useState('');
  const [customPricePath, setCustomPricePath] = useState('product.price');
  const [customListPath, setCustomListPath] = useState('');
  const [customStockPath, setCustomStockPath] = useState('');
  const [customPriceUnit, setCustomPriceUnit] = useState<'dollars' | 'cents'>('dollars');

  // Bookmarklet state
  const [bookmarkletBaseUrl, setBookmarkletBaseUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
  );
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);
  const bookmarkletAnchorRef = useRef<HTMLAnchorElement | null>(null);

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

  const bookmarkletCode = buildBookmarkletCode(bookmarkletBaseUrl, apiToken, passcodeEnabled);

  useEffect(() => {
    if (bookmarkletAnchorRef.current) {
      bookmarkletAnchorRef.current.setAttribute('href', bookmarkletCode);
    }
  }, [bookmarkletCode]);

  if (!settings) {
    return <div className="p-8 text-sm text-slate-400">Loading settings...</div>;
  }

  const handleSave = async (overrideSettings?: AppSettings) => {
    const res = await api.updateSettings(overrideSettings ?? settings);
    setSettings(res.settings);
    setStatusMsg('Settings saved.');
    onRefreshAll();
  };

  const handleSyncCamelRss = async () => {
    setSyncingRss(true);
    try {
      await api.updateSettings(settings);
      const summary = await api.syncCamelRss();
      setRssSummary(summary);
      await load();
      onRefreshAll();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to sync CamelCamelCamel RSS feeds');
    } finally {
      setSyncingRss(false);
    }
  };

  const handleAddCamelFeed = async () => {
    const url = newFeedUrl.trim();
    if (!url) return;
    const nextSettings: AppSettings = {
      ...settings,
      camelRss: {
        ...settings.camelRss,
        enabled: true,
        feeds: [
          ...settings.camelRss.feeds,
          {
            id: `feed_${Date.now()}`,
            name: newFeedName.trim() || 'CamelCamelCamel Watchlist',
            url,
            enabled: true,
            lastSyncedAt: null,
            lastError: null,
            lastMatchedCount: 0,
          },
        ],
      },
    };
    setNewFeedName('');
    setNewFeedUrl('');
    await handleSave(nextSettings);
  };

  const handleAddCustomApi = async () => {
    if (!customName.trim() || !customUrlTemplate.trim() || !customPricePath.trim()) {
      setStatusMsg('Custom API requires Name, URL Template, and Price JSON Path.');
      return;
    }

    const parsedRetailers = customRetailers
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean) as Array<RetailerType | '*'>;

    const headers: Record<string, string> = {};
    for (const line of customHeadersText.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        headers[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
    }

    const entry: CustomApiProvider = {
      id: `api_${Date.now()}`,
      name: customName.trim(),
      enabled: true,
      retailers: parsedRetailers.length > 0 ? parsedRetailers : ['*'],
      urlTemplate: customUrlTemplate.trim(),
      method: 'GET',
      apiKey: customApiKey.trim(),
      headers,
      priceJsonPath: customPricePath.trim(),
      listPriceJsonPath: customListPath.trim(),
      inStockJsonPath: customStockPath.trim(),
      priceUnit: customPriceUnit,
    };

    const nextSettings: AppSettings = {
      ...settings,
      priceProviders: {
        ...settings.priceProviders,
        customApis: [...settings.priceProviders.customApis, entry],
      },
    };

    setCustomName('');
    setCustomUrlTemplate('');
    setCustomApiKey('');
    setCustomHeadersText('');
    setCustomListPath('');
    setCustomStockPath('');
    setShowCustomForm(false);
    await handleSave(nextSettings);
  };

  const applyCustomPreset = (preset: 'rainforest' | 'blank') => {
    if (preset === 'rainforest') {
      setCustomName('Rainforest API (Amazon)');
      setCustomRetailers('amazon');
      setCustomUrlTemplate(
        'https://api.rainforestapi.com/request?api_key={apiKey}&type=product&amazon_domain=amazon.com&asin={sku}'
      );
      setCustomPricePath('product.buybox_winner.price.value');
      setCustomListPath('product.buybox_winner.rrp.value');
      setCustomStockPath('product.buybox_winner.availability.type');
      setCustomPriceUnit('dollars');
    } else {
      setCustomName('My Store Price API');
      setCustomRetailers('home_depot, lowes');
      setCustomUrlTemplate('https://api.example.com/v1/price?sku={sku}&apiKey={apiKey}');
      setCustomPricePath('price');
      setCustomListPath('regularPrice');
      setCustomStockPath('inStock');
      setCustomPriceUnit('dollars');
    }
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
          onClick={() => void handleSave()}
          className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          Save Settings
        </button>
      </section>

      {/* Price API Providers (SerpApi, Best Buy, Custom JSON APIs) */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Plug className="h-4 w-4 text-sky-400" />
              Price API Providers (Home Depot, Lowe&apos;s, Best Buy &amp; Custom APIs)
            </h2>
            <p className="text-xs text-slate-400">
              Use official or third-party product pricing APIs instead of direct HTML polling when stores enforce bot checks.
            </p>
          </div>
          <button
            onClick={() => void handleSave()}
            className="rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            Save API Config
          </button>
        </div>

        {/* SerpApi */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-white">
            <input
              type="checkbox"
              checked={settings.priceProviders.serpapi.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  priceProviders: {
                    ...settings.priceProviders,
                    serpapi: {
                      ...settings.priceProviders.serpapi,
                      enabled: e.target.checked,
                    },
                  },
                })
              }
            />
            SerpApi (Home Depot Product API + Google Shopping fallback for Lowe&apos;s &amp; more)
          </label>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="password"
              value={settings.priceProviders.serpapi.apiKey}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  priceProviders: {
                    ...settings.priceProviders,
                    serpapi: {
                      ...settings.priceProviders.serpapi,
                      apiKey: e.target.value,
                    },
                  },
                })
              }
              placeholder="SerpApi Private API Key"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={settings.priceProviders.serpapi.zipCode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  priceProviders: {
                    ...settings.priceProviders,
                    serpapi: {
                      ...settings.priceProviders.serpapi,
                      zipCode: e.target.value,
                    },
                  },
                })
              }
              placeholder="Delivery ZIP code (optional, e.g. 30301)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={settings.priceProviders.serpapi.useGoogleShoppingFallback}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  priceProviders: {
                    ...settings.priceProviders,
                    serpapi: {
                      ...settings.priceProviders.serpapi,
                      useGoogleShoppingFallback: e.target.checked,
                    },
                  },
                })
              }
            />
            Use Google Shopping API fallback for Lowe&apos;s &amp; other selected retailers
          </label>
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">
              Route these retailers through SerpApi:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_SELECTABLE_RETAILERS.map((ret) => {
                const selected = settings.priceProviders.serpapi.retailers.includes(ret);
                return (
                  <button
                    key={ret}
                    type="button"
                    onClick={() => {
                      const next = selected
                        ? settings.priceProviders.serpapi.retailers.filter((r) => r !== ret)
                        : [...settings.priceProviders.serpapi.retailers, ret];
                      setSettings({
                        ...settings,
                        priceProviders: {
                          ...settings.priceProviders,
                          serpapi: { ...settings.priceProviders.serpapi, retailers: next },
                        },
                      });
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      selected
                        ? 'border-sky-500/50 bg-sky-500/20 text-sky-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {retailerDisplayName(ret)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Best Buy Official API */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-white">
            <input
              type="checkbox"
              checked={settings.priceProviders.bestbuy.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  priceProviders: {
                    ...settings.priceProviders,
                    bestbuy: {
                      ...settings.priceProviders.bestbuy,
                      enabled: e.target.checked,
                    },
                  },
                })
              }
            />
            Best Buy Official Developer API
          </label>
          <input
            type="password"
            value={settings.priceProviders.bestbuy.apiKey}
            onChange={(e) =>
              setSettings({
                ...settings,
                priceProviders: {
                  ...settings.priceProviders,
                  bestbuy: {
                    ...settings.priceProviders.bestbuy,
                    apiKey: e.target.value,
                  },
                },
              })
            }
            placeholder="Best Buy API Key (developer.bestbuy.com)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <p className="text-[11px] text-slate-400">
            Automatically extracts the 7-digit SKU from any tracked <code className="text-slate-300">bestbuy.com</code> product link and queries <code className="text-slate-300">api.bestbuy.com/v1/products</code>.
          </p>
        </div>

        {/* Custom JSON APIs */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-white">
                Custom JSON Price APIs (Extensible)
              </div>
              <div className="text-[11px] text-slate-400">
                Add DigiKey, Mouser, Keepa, Rainforest, or any JSON REST API using placeholders <code className="text-sky-300">{'{sku}'}</code>, <code className="text-sky-300">{'{url}'}</code>, <code className="text-sky-300">{'{query}'}</code>, <code className="text-sky-300">{'{apiKey}'}</code>.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomForm(!showCustomForm)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5 text-sky-400" />
              {showCustomForm ? 'Close Form' : 'Add Custom API'}
            </button>
          </div>

          {settings.priceProviders.customApis.length > 0 && (
            <div className="space-y-2">
              {settings.priceProviders.customApis.map((apiCfg) => (
                <div
                  key={apiCfg.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5 text-xs"
                >
                  <label className="flex items-center gap-2 font-medium text-white">
                    <input
                      type="checkbox"
                      checked={apiCfg.enabled}
                      onChange={(e) => {
                        const next = settings.priceProviders.customApis.map((c) =>
                          c.id === apiCfg.id ? { ...c, enabled: e.target.checked } : c
                        );
                        setSettings({
                          ...settings,
                          priceProviders: { ...settings.priceProviders, customApis: next },
                        });
                      }}
                    />
                    <span>{apiCfg.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {apiCfg.retailers.join(', ')}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      path: <code>{apiCfg.priceJsonPath}</code>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = settings.priceProviders.customApis.filter(
                        (c) => c.id !== apiCfg.id
                      );
                      setSettings({
                        ...settings,
                        priceProviders: { ...settings.priceProviders, customApis: next },
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          {showCustomForm && (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span>Quick preset:</span>
                <button
                  type="button"
                  onClick={() => applyCustomPreset('rainforest')}
                  className="rounded-lg border border-slate-700 px-2 py-1 text-slate-200 hover:bg-slate-800"
                >
                  Rainforest API (Amazon)
                </button>
                <button
                  type="button"
                  onClick={() => applyCustomPreset('blank')}
                  className="rounded-lg border border-slate-700 px-2 py-1 text-slate-200 hover:bg-slate-800"
                >
                  Generic JSON Template
                </button>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Provider Name (e.g. Rainforest API)"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={customRetailers}
                  onChange={(e) => setCustomRetailers(e.target.value)}
                  placeholder="Retailers (e.g. amazon, home_depot or *)"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </div>
              <input
                type="url"
                value={customUrlTemplate}
                onChange={(e) => setCustomUrlTemplate(e.target.value)}
                placeholder="URL Template (e.g. https://api.example.com/item?sku={sku}&key={apiKey})"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="password"
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  placeholder="API Key (substitutes {apiKey})"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <select
                  value={customPriceUnit}
                  onChange={(e) =>
                    setCustomPriceUnit(e.target.value === 'cents' ? 'cents' : 'dollars')
                  }
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="dollars">API returns price in Dollars (e.g. 49.99)</option>
                  <option value="cents">API returns price in Cents (e.g. 4999)</option>
                </select>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={customPricePath}
                  onChange={(e) => setCustomPricePath(e.target.value)}
                  placeholder="Price JSON path (e.g. product.price)"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={customListPath}
                  onChange={(e) => setCustomListPath(e.target.value)}
                  placeholder="List Price path (optional)"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={customStockPath}
                  onChange={(e) => setCustomStockPath(e.target.value)}
                  placeholder="In-Stock path (optional)"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </div>
              <textarea
                rows={2}
                value={customHeadersText}
                onChange={(e) => setCustomHeadersText(e.target.value)}
                placeholder="Optional headers (one per line, e.g. Authorization: Bearer {apiKey})"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => void handleAddCustomApi()}
                className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Save Custom API Provider
              </button>
            </div>
          )}
        </div>
      </section>

      {/* CamelCamelCamel Watchlist RSS Feeds */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <Rss className="h-4 w-4 text-amber-400" />
              CamelCamelCamel Watchlist RSS Feeds (Amazon)
            </h2>
            <p className="text-xs text-slate-400">
              Subscribe to your personal CamelCamelCamel RSS feed URLs to ingest Amazon price drops by ASIN and trigger Real Sale alerts automatically.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={syncingRss}
              onClick={() => void handleSyncCamelRss()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingRss ? 'animate-spin' : ''}`} />
              {syncingRss ? 'Syncing...' : 'Sync RSS Feeds Now'}
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              className="rounded-xl bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Save RSS Config
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={settings.camelRss.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  camelRss: { ...settings.camelRss, enabled: e.target.checked },
                })
              }
            />
            Enable automatic CamelCamelCamel RSS polling
          </label>
          <label className="text-xs text-slate-300">
            Poll Interval (minutes, min 15)
            <input
              type="number"
              min={15}
              max={1440}
              value={settings.camelRss.checkIntervalMinutes}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  camelRss: {
                    ...settings.camelRss,
                    checkIntervalMinutes: Math.max(15, Number(e.target.value) || 60),
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </label>
        </div>

        {rssSummary && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
            Checked {rssSummary.feedsChecked} feed(s): parsed {rssSummary.itemsParsed} entries, matched{' '}
            {rssSummary.listingsMatched} tracked Amazon listing(s), recorded{' '}
            {rssSummary.snapshotsRecorded} snapshot(s), fired {rssSummary.alertsCreated} alert(s).
          </div>
        )}

        {settings.camelRss.feeds.length > 0 && (
          <div className="space-y-2">
            {settings.camelRss.feeds.map((feed) => (
              <div
                key={feed.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <label className="flex items-center gap-2 font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={feed.enabled}
                      onChange={(e) => {
                        const nextFeeds = settings.camelRss.feeds.map((f) =>
                          f.id === feed.id ? { ...f, enabled: e.target.checked } : f
                        );
                        setSettings({
                          ...settings,
                          camelRss: { ...settings.camelRss, feeds: nextFeeds },
                        });
                      }}
                    />
                    <span>{feed.name}</span>
                    {feed.lastError ? (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                        {feed.lastError}
                      </span>
                    ) : feed.lastSyncedAt ? (
                      <span className="text-[10px] text-emerald-300">
                        Synced {new Date(feed.lastSyncedAt).toLocaleString()} ({feed.lastMatchedCount ?? 0} matched)
                      </span>
                    ) : null}
                  </label>
                  <div className="truncate text-[11px] text-slate-400">{feed.url}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextFeeds = settings.camelRss.feeds.filter((f) => f.id !== feed.id);
                    setSettings({
                      ...settings,
                      camelRss: { ...settings.camelRss, feeds: nextFeeds },
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid gap-2.5 sm:grid-cols-[1fr_2fr_auto]">
          <input
            type="text"
            value={newFeedName}
            onChange={(e) => setNewFeedName(e.target.value)}
            placeholder="Feed label (e.g. Bathroom Remodel)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <input
            type="url"
            value={newFeedUrl}
            onChange={(e) => setNewFeedUrl(e.target.value)}
            placeholder="https://camelcamelcamel.com/top_drops/feed or your Camel watchlist RSS URL"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => void handleAddCamelFeed()}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" /> Add Feed
          </button>
        </div>
      </section>

      {/* One-Click Browser Price Clipper Bookmarklet */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <Bookmark className="h-4 w-4 text-emerald-400" />
          One-Click Browser Price Clipper Bookmarklet
        </h2>
        <p className="text-xs text-slate-400">
          When viewing a Home Depot, Lowe&apos;s, Amazon, or Best Buy product page in your browser, click this bookmark to send the live price straight to Workbench (zero bot checks, works alongside your normal browsing session).
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="text-xs text-slate-300">
            Workbench Server URL
            <input
              type="url"
              value={bookmarkletBaseUrl}
              onChange={(e) => setBookmarkletBaseUrl(e.target.value)}
              placeholder="http://192.168.50.249:3000"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <a
              ref={bookmarkletAnchorRef}
              onClick={(e) => {
                e.preventDefault();
                setStatusMsg(
                  'Drag the "Save Price to Workbench" button to your browser bookmarks bar (or click Copy Bookmarklet Code).'
                );
              }}
              draggable
              className="inline-flex cursor-grab items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <Bookmark className="h-3.5 w-3.5" /> Save Price to Workbench
            </a>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(bookmarkletCode);
                setCopiedBookmarklet(true);
                setTimeout(() => setCopiedBookmarklet(false), 1800);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              {copiedBookmarklet ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedBookmarklet ? 'Copied Code' : 'Copy Bookmarklet Code'}
            </button>
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          Tip: Drag the green button onto your browser&apos;s bookmarks bar. On HTTPS store pages targeting an HTTP LAN server, it safely opens a confirmation tab back to Workbench with the captured price pre-filled.
        </p>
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
