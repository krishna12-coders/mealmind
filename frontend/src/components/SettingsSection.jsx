import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  CloudRain,
  Database,
  Download,
  Globe,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sun,
} from 'lucide-react';
import { api } from '../api';

const PRESETS = [
  { id: 'low_waste', label: 'Low Waste', buffer: 5 },
  { id: 'balanced', label: 'Balanced', buffer: 10 },
  { id: 'no_stockout', label: 'Never Run Out', buffer: 20 },
];

export default function SettingsSection({
  settings,
  timelines,
  onSaveSettings,
  onToggleTimeline,
  onResetDefaults,
  onDataReset,
}) {
  const [form, setForm] = useState(settings);
  const [publicApis, setPublicApis] = useState([]);
  const [savedBanner, setSavedBanner] = useState(false);
  const [resettingData, setResettingData] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    api
      .getPublicApis()
      .then((res) => setPublicApis(res.apis || []))
      .catch(() => {});
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    onSaveSettings(form);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2500);
  }

  async function handleReloadSample() {
    setResettingData(true);
    try {
      await onDataReset?.();
    } finally {
      setResettingData(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Appearance & Kitchen Rules */}
        <div className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-5 shadow-2xs">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sliders className="h-5 w-5 text-olive-700" />
              <h2 className="text-base font-bold text-olive-900">Appearance & Kitchen Rules</h2>
            </div>
            {savedBanner && (
              <span className="flex items-center gap-1 rounded-lg bg-olive-100 px-2.5 py-1 text-xs font-semibold text-olive-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Saved
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            {/* Light / Dark Mode */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-olive-800">Theme Mode</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...form, theme: 'light' };
                    setForm(next);
                    onSaveSettings(next);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold transition ${
                    form.theme !== 'dark'
                      ? 'border-olive-700 bg-olive-700 text-white'
                      : 'border-sage-300 bg-sage-50/50 text-olive-900 hover:bg-sage-100'
                  }`}
                >
                  <Sun className="h-4 w-4 shrink-0" />
                  <span>
                    Light<span className="hidden sm:inline"> (Warm Cream)</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...form, theme: 'dark' };
                    setForm(next);
                    onSaveSettings(next);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold transition ${
                    form.theme === 'dark'
                      ? 'border-olive-700 bg-olive-700 text-white'
                      : 'border-sage-300 bg-sage-50/50 text-olive-900 hover:bg-sage-100'
                  }`}
                >
                  <Moon className="h-4 w-4 shrink-0" />
                  <span>
                    Dark<span className="hidden sm:inline"> (Deep Maroon)</span>
                  </span>
                </button>
              </div>
            </div>

            {/* Strategy Presets */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-olive-800">
                Strategy Preset
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {PRESETS.map((p) => {
                  const active = form.defaultBufferPct === p.buffer;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setForm({ ...form, defaultBufferPct: p.buffer })}
                      className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                        active
                          ? 'border-olive-700 bg-olive-700 text-white'
                          : 'border-sage-300 bg-sage-50/50 text-olive-900 hover:bg-sage-100'
                      }`}
                    >
                      {p.label} ({p.buffer}%)
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-olive-800">
                  Portion Rounding
                </label>
                <select
                  value={form.roundingStep}
                  onChange={(e) => setForm({ ...form, roundingStep: Number(e.target.value) })}
                  className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                >
                  <option value={1}>Exact (1 portion)</option>
                  <option value={5}>Batch of 5</option>
                  <option value={10}>Batch of 10</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-olive-800">
                  Default Model
                </label>
                <select
                  value={form.defaultModelMode}
                  onChange={(e) => setForm({ ...form, defaultModelMode: e.target.value })}
                  className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                >
                  <option value="auto">Auto (Lowest Error)</option>
                  <option value="baseline">7-Day Average</option>
                  <option value="random_forest">Random Forest</option>
                </select>
              </div>
            </div>

            {/* Meal Slot Toggles */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-olive-800">
                Active Meal Slots
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(timelines || []).map((tl) => {
                  const isOn = Boolean(tl.active ?? 1);
                  return (
                    <button
                      key={tl.name}
                      type="button"
                      onClick={() => onToggleTimeline?.(tl.name, !isOn)}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        isOn
                          ? 'border-olive-700 bg-olive-100 text-olive-900'
                          : 'border-sage-200 bg-sage-50 text-sage-500 line-through'
                      }`}
                    >
                      {tl.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={onResetDefaults}
                className="flex items-center gap-1.5 rounded-xl border border-sage-300 bg-white px-3.5 py-2 text-xs font-semibold text-sage-700 hover:bg-sage-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Settings
              </button>
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                className="flex items-center gap-2 rounded-xl bg-olive-700 px-4 py-2 text-sm font-semibold text-white hover:bg-olive-800"
              >
                <Save className="h-4 w-4" />
                Save Settings
              </motion.button>
            </div>
          </form>
        </div>

        {/* Weather Alerts & Data Controls */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-5 shadow-2xs">
            <div className="mb-4 flex items-center gap-2.5">
              <CloudRain className="h-5 w-5 text-saffron-600" />
              <h2 className="text-base font-bold text-olive-900">Weather & Alerts</h2>
            </div>

            <div className="space-y-3 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-sage-200 bg-sage-50/60 px-3.5 py-2.5">
                <span className="font-semibold text-olive-900">Auto-detect Public Holidays</span>
                <input
                  type="checkbox"
                  checked={form.autoHoliday}
                  onChange={(e) => {
                    const next = { ...form, autoHoliday: e.target.checked };
                    setForm(next);
                    onSaveSettings(next);
                  }}
                  className="accent-olive-700"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-sage-200 bg-sage-50/60 px-3.5 py-2.5">
                <span className="font-semibold text-olive-900">
                  Live Weather API (Uncheck for Offline Mode)
                </span>
                <input
                  type="checkbox"
                  checked={form.useLiveWeather}
                  onChange={(e) => {
                    const next = { ...form, useLiveWeather: e.target.checked };
                    setForm(next);
                    onSaveSettings(next);
                  }}
                  className="accent-olive-700"
                />
              </label>

              <div className="flex items-center justify-between rounded-xl border border-sage-200 bg-sage-50/60 px-3.5 py-2.5">
                <span className="font-semibold text-olive-900">Rain Alert Threshold (mm)</span>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={form.rainAlertMm}
                  onChange={(e) => {
                    const next = { ...form, rainAlertMm: Number(e.target.value) };
                    setForm(next);
                    onSaveSettings(next);
                  }}
                  className="w-20 rounded-lg border border-sage-300 bg-white px-2.5 py-1 text-center font-bold"
                />
              </div>
            </div>
          </div>

          {/* Data & Demo Controls */}
          <div className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-5 shadow-2xs">
            <div className="mb-4 flex items-center gap-2.5">
              <Database className="h-5 w-5 text-olive-700" />
              <h2 className="text-base font-bold text-olive-900">Data & Demo Controls</h2>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <a
                href={api.exportCsvUrl}
                download="mealmind_sales_export.csv"
                className="flex items-center justify-center gap-2 rounded-xl border border-sage-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-olive-900 hover:bg-sage-50"
              >
                <Download className="h-4 w-4 text-olive-700" />
                Export Sales CSV
              </a>
              <button
                type="button"
                onClick={handleReloadSample}
                disabled={resettingData}
                className="flex items-center justify-center gap-2 rounded-xl bg-saffron-100 px-3.5 py-2.5 text-xs font-bold text-saffron-700 hover:bg-saffron-200/70 disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${resettingData ? 'animate-spin' : ''}`} />
                {resettingData ? 'Reloading...' : 'Reload Sample Data'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Connected Public APIs */}
      <div className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-5 shadow-2xs">
        <div className="mb-3 flex items-center gap-2">
          <Globe className="h-4 w-4 text-saffron-600" />
          <h2 className="text-sm font-bold text-olive-900">Connected APIs & Firebase</h2>
        </div>
        <div className="grid gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {publicApis.map((item) => (
            <div
              key={item.name}
              className="rounded-xl border border-sage-200 bg-sage-50/60 px-3 py-2.5"
            >
              <div className="font-bold text-olive-900">{item.name}</div>
              <div className="mt-0.5 text-sage-600">{item.usage}</div>
            </div>
          ))}
          <div className="rounded-xl border border-olive-200 bg-olive-50 px-3 py-2.5">
            <div className="font-bold text-olive-900">Firebase (mealmind-ai-3d89e)</div>
            <div className="mt-0.5 text-olive-800">Auth, Google Sign-In & Firestore</div>
          </div>
        </div>
      </div>
    </div>
  );
}
