import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  CloudRain,
  Compass,
  Flame,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api';

const MEAL_TIMELINE_SLOTS = [
  { name: 'Breakfast', window: '06:30 – 09:00' },
  { name: 'Lunch', window: '12:00 – 14:00' },
  { name: 'Snack', window: '16:00 – 19:00' },
  { name: 'Dinner', window: '20:00 – 23:00' },
];

const SEASONAL_MENU_GUIDE = {
  Summer: [
    { slot: 'Breakfast', dish: 'Curd Rice / Poha + Mint Chaas', note: 'Light, cooling morning prep' },
    { slot: 'Lunch', dish: 'Dal Tadka + Jeera Rice + Boondi Raita', note: 'High summer hydration pairing' },
    { slot: 'Snack', dish: 'Cold Coffee / Mango Lassi + Sprout Chaat', note: 'Beat afternoon heat' },
    { slot: 'Dinner', dish: 'Phulka + Bhindi Masala + Cucumber Salad', note: 'Low-oil light dinner demand' },
  ],
  Monsoon: [
    { slot: 'Breakfast', dish: 'Masala Chai + Hot Poha / Aloo Paratha', note: 'Rainy morning comfort surge' },
    { slot: 'Lunch', dish: 'Rajma Chawal / Khichdi + Kadhi', note: 'Warm comfort bowl demand' },
    { slot: 'Snack', dish: 'Masala Chai + Samosa / Vada Pav', note: 'Peak monsoon tea-time spike' },
    { slot: 'Dinner', dish: 'Hot Tomato Soup + Paneer Butter Masala', note: 'Cozy rainy evening meal' },
  ],
  'Post-monsoon': [
    { slot: 'Breakfast', dish: 'Masala Dosa + Filter Coffee', note: 'Crisp pleasant morning demand' },
    { slot: 'Lunch', dish: 'Paneer Thali + Jeera Rice', note: 'Festive & balanced midday plate' },
    { slot: 'Snack', dish: 'Veg Sandwich + Masala Chai', note: 'Steady campus evening snacking' },
    { slot: 'Dinner', dish: 'Veg / Chicken Biryani + Raita', note: 'Peak post-monsoon festive orders' },
  ],
  Winter: [
    { slot: 'Breakfast', dish: 'Aloo / Methi Paratha + Curd + Ginger Tea', note: 'High winter morning appetite' },
    { slot: 'Lunch', dish: 'Dal Makhani / Paneer Thali + Roti', note: 'Rich seasonal winter staple' },
    { slot: 'Snack', dish: 'Hot Samosa / Veg Cutlet + Hot Coffee', note: 'Evening warmth & crunch' },
    { slot: 'Dinner', dish: 'Chicken / Veg Biryani + Dal Tadka & Roti', note: 'Hearty winter dinner rush' },
  ],
};

export default function IntelligenceSection({ branchId = 1, targetDate, city, forecast }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [seasonal, setSeasonal] = useState(null);
  const [selectedSeasonTab, setSelectedSeasonTab] = useState(null);
  const [weatherSignals, setWeatherSignals] = useState(null);
  const [hourlyData, setHourlyData] = useState(null);
  const [prepDecisions, setPrepDecisions] = useState(null);
  const [stockouts, setStockouts] = useState(null);

  async function loadIntelligence() {
    setLoading(true);
    setError(null);
    try {
      const hasForecastHourly = Boolean(forecast?.hourly_distribution);
      if (hasForecastHourly && !hourlyData) {
        setHourlyData(forecast.hourly_distribution);
      }
      const [seasRes, sigRes, hrRes, prepRes, stockRes] = await Promise.all([
        api.getSeasonalIntelligence({ targetDate, branchId }),
        api.getWeatherSignals({
          targetDate,
          branchId,
          city,
          temperature: forecast?.weather?.temperature,
          precipitation: forecast?.weather?.precipitation,
        }),
        hasForecastHourly
          ? Promise.resolve(forecast.hourly_distribution)
          : api.getHourlyForecast({ targetDate, branchId, city }),
        api.getPrepDecisions({
          target_date: targetDate || undefined,
          branch_id: branchId,
          city: city || 'Mumbai',
          use_live_weather: !forecast?.weather,
        }),
        api.getStockoutAnalytics({ targetDate, branchId, city }),
      ]);
      setSeasonal(seasRes);
      setWeatherSignals(sigRes);
      setHourlyData(hrRes);
      setPrepDecisions(prepRes);
      setStockouts(stockRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadIntelligence();
  }, [branchId, targetDate, city]);

  if (loading && !seasonal && !weatherSignals && !prepDecisions) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-sage-200 bg-white p-10 text-sm text-sage-700">
        <Loader2 className="h-5 w-5 animate-spin text-olive-700" />
        Loading Seasonal, Climate &amp; Prep Intelligence...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-olive-900">
            Climate, Seasonal & Hourly Prep Intelligence
          </h2>
          <p className="text-xs text-sage-600">
            Historical seasonal popularity, weather signal attribution, hourly demand curve & dynamic prep decisions.
          </p>
        </div>
        <button
          type="button"
          onClick={loadIntelligence}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sage-300 bg-white px-3.5 py-2 text-xs font-bold text-olive-900 hover:bg-sage-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Signals
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Hourly Demand Grouped into 4 Meal Timelines */}
      {hourlyData?.hourly?.length > 0 && (
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-olive-700" />
              <h3 className="text-base font-bold text-olive-900">
                Hourly Demand by 4 Meal Timelines
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-saffron-100 px-3 py-1 font-bold text-saffron-800">
                Peak Hour: {hourlyData.peak_hour} ({hourlyData.peak_demand} portions)
              </span>
              <span className="rounded-full bg-sage-100 px-3 py-1 font-semibold text-olive-800">
                {hourlyData.items_count} dishes modeled
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {MEAL_TIMELINE_SLOTS.map((slot) => {
              const slotHours = hourlyData.hourly.filter(
                (h) => (h.meal_period || '').toLowerCase() === slot.name.toLowerCase()
              );
              const totalDem = slotHours.reduce((s, h) => s + Number(h.predicted_demand || 0), 0);
              const totalLow = slotHours.reduce((s, h) => s + Number(h.lower_demand || 0), 0);
              const totalHigh = slotHours.reduce((s, h) => s + Number(h.upper_demand || 0), 0);

              return (
                <div
                  key={slot.name}
                  className="rounded-xl border border-sage-200 bg-sage-50/50 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-olive-900">{slot.name}</span>
                    <span className="rounded-full bg-olive-100 px-2 py-0.5 text-[10px] font-bold text-olive-800">
                      {slot.window}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xl font-extrabold text-[#631729]">
                    {Math.round(totalDem)} <span className="text-xs font-normal text-sage-600">portions</span>
                  </div>
                  <div className="text-[10px] text-sage-600">
                    Range: {Math.round(totalLow)}–{Math.round(totalHigh)}
                  </div>

                  <div className="mt-2.5 space-y-1.5 border-t border-sage-200/70 pt-2">
                    {slotHours.length === 0 ? (
                      <div className="text-[11px] text-sage-500">No hourly rows</div>
                    ) : (
                      slotHours.map((h) => {
                        const pct = hourlyData.peak_demand
                          ? Math.round((h.predicted_demand / hourlyData.peak_demand) * 100)
                          : 0;
                        const isPeak = h.hour === hourlyData.peak_hour;
                        return (
                          <div key={h.hour} className="text-[11px]">
                            <div className="flex items-center justify-between font-semibold text-olive-900">
                              <span>{h.hour}</span>
                              <span>{h.predicted_demand}</span>
                            </div>
                            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-sage-200">
                              <div
                                className={`h-full rounded-full ${isPeak ? 'bg-saffron-500' : 'bg-olive-700'}`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Seasonal Food Intelligence */}
      {seasonal && (
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-saffron-600" />
              <h3 className="text-base font-bold text-olive-900">
                Seasonal Food Intelligence · Active: {seasonal.active_season}
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {['Summer', 'Monsoon', 'Post-monsoon', 'Winter'].map((s) => {
                const activeTab = (selectedSeasonTab || seasonal.active_season) === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSelectedSeasonTab(s)}
                    className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                      activeTab
                        ? 'bg-olive-700 text-white'
                        : 'bg-sage-100 text-olive-800 hover:bg-saffron-100'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Summer / Monsoon / Winter Menu Guide */}
          {(() => {
            const activeSeason = selectedSeasonTab || seasonal.active_season || 'Winter';
            const guideList = SEASONAL_MENU_GUIDE[activeSeason] || SEASONAL_MENU_GUIDE.Winter;
            return (
              <div className="mb-4 rounded-xl border border-saffron-200 bg-saffron-50/60 p-3.5">
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-saffron-800">
                  {activeSeason} Recommended Menu by 4 Meal Timelines
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {guideList.map((g) => (
                    <div key={g.slot} className="rounded-xl border border-sage-200 bg-white p-2.5">
                      <div className="text-[10px] font-bold uppercase text-olive-700">{g.slot}</div>
                      <div className="mt-0.5 text-xs font-bold text-olive-900">{g.dish}</div>
                      <div className="mt-0.5 text-[11px] text-sage-600">{g.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-sage-200 bg-sage-50/50 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-olive-800">
                <TrendingUp className="h-3.5 w-3.5 text-olive-700" />
                Rising in {seasonal.active_season}
              </div>
              {(seasonal.active_season_highlights?.rising || []).length === 0 ? (
                <p className="text-xs text-sage-600">No strong seasonal surge items detected yet.</p>
              ) : (
                <div className="space-y-2">
                  {seasonal.active_season_highlights.rising.slice(0, 5).map((item, idx) => (
                    <div
                      key={`${item.item_name}-${idx}`}
                      className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-sage-200"
                    >
                      <div>
                        <span className="font-bold text-olive-900">{item.item_name}</span>
                        <span className="ml-2 text-sage-600">{item.timeline || item.meal_period}</span>
                      </div>
                      <span className="font-bold text-olive-700">
                        +{item.growth_vs_annual_pct ?? item.delta_pct ?? 0}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-sage-200 bg-sage-50/50 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-saffron-700">
                <TrendingDown className="h-3.5 w-3.5 text-saffron-600" />
                Declining in {seasonal.active_season}
              </div>
              {(seasonal.active_season_highlights?.declining || []).length === 0 ? (
                <p className="text-xs text-sage-600">No notable seasonal declines detected.</p>
              ) : (
                <div className="space-y-2">
                  {seasonal.active_season_highlights.declining.slice(0, 5).map((item, idx) => (
                    <div
                      key={`${item.item_name}-${idx}`}
                      className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-sage-200"
                    >
                      <div>
                        <span className="font-bold text-olive-900">{item.item_name}</span>
                        <span className="ml-2 text-sage-600">{item.timeline || item.meal_period}</span>
                      </div>
                      <span className="font-bold text-rose-700">
                        {item.growth_vs_annual_pct ?? item.delta_pct ?? 0}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Climate & Weather Signal Attribution */}
      {weatherSignals && (
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CloudRain className="h-4 w-4 text-saffron-600" />
              <h3 className="text-base font-bold text-olive-900">
                Climate & Weather Signal Attribution
              </h3>
            </div>
            <span className="rounded-full bg-sage-100 px-3 py-1 text-xs font-semibold text-olive-800">
              {weatherSignals.days_analyzed ?? 0} days analyzed
            </span>
          </div>

          {weatherSignals.overall_correlations && (
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              {[
                {
                  label: 'Temperature Corr.',
                  val: weatherSignals.overall_correlations.temperature,
                  icon: Thermometer,
                },
                {
                  label: 'Precipitation Corr.',
                  val: weatherSignals.overall_correlations.precipitation,
                  icon: CloudRain,
                },
                {
                  label: 'Cloud Cover Corr.',
                  val: weatherSignals.overall_correlations.cloud_cover,
                  icon: Compass,
                },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div
                    key={c.label}
                    className="flex items-center justify-between rounded-xl border border-sage-200 bg-sage-50/50 px-3.5 py-2.5 text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-semibold text-sage-700">
                      <Icon className="h-3.5 w-3.5 text-olive-700" />
                      {c.label}
                    </span>
                    <span className="font-bold text-olive-900">
                      {c.val != null ? Number(c.val).toFixed(2) : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {weatherSignals.active_signals?.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {weatherSignals.active_signals.map((sig, i) => (
                <span
                  key={i}
                  className="rounded-lg bg-saffron-100 px-2.5 py-1 text-xs font-semibold text-saffron-800"
                >
                  {typeof sig === 'string' ? sig : sig.label || sig.signal || JSON.stringify(sig)}
                </span>
              ))}
            </div>
          )}

          {weatherSignals.item_attributions?.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {weatherSignals.item_attributions.slice(0, 6).map((attr, idx) => (
                <div
                  key={`${attr.item_name}-${idx}`}
                  className="rounded-xl border border-sage-200 bg-sage-50/40 p-3 text-xs"
                >
                  <div className="font-bold text-olive-900">{attr.item_name}</div>
                  <div className="mt-1 text-sage-700">
                    {attr.summary || attr.driver || `Impact: ${attr.impact_pct ?? 0}%`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Stockout Risk & Dynamic Prep Decision Engine */}
      <div className="grid gap-5 lg:grid-cols-2">
        {stockouts && (
          <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                <h3 className="text-base font-bold text-olive-900">Stockout Risk Alerts</h3>
              </div>
              <div className="flex gap-1.5 text-[11px] font-bold">
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                  High: {stockouts.high_risk_count ?? 0}
                </span>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                  Med: {stockouts.medium_risk_count ?? 0}
                </span>
              </div>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {(stockouts.items || []).slice(0, 8).map((st, idx) => (
                <div
                  key={`${st.item_name}-${idx}`}
                  className="flex items-center justify-between rounded-xl border border-sage-200 bg-sage-50/40 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-olive-900">{st.item_name}</div>
                    <div className="text-[11px] text-sage-600">
                      {st.timeline} • Historical stockout: {st.historical_stockout_rate_pct ?? 0}%
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      st.risk_level === 'high'
                        ? 'bg-rose-100 text-rose-800'
                        : st.risk_level === 'medium'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-olive-100 text-olive-800'
                    }`}
                  >
                    {st.risk_level || 'low'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {prepDecisions && (
          <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-saffron-600" />
                <h3 className="text-base font-bold text-olive-900">
                  Dynamic Prep Decision Engine
                </h3>
              </div>
              <div className="flex gap-1.5 text-[11px] font-semibold">
                <span className="rounded-full bg-sage-100 px-2.5 py-0.5 text-olive-900">
                  Demand: {prepDecisions.total_predicted_demand}
                </span>
                <span className="rounded-full bg-saffron-100 px-2.5 py-0.5 text-saffron-800">
                  Prep: {prepDecisions.total_recommended_prep}
                </span>
              </div>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {(prepDecisions.decisions || []).slice(0, 8).map((d, idx) => (
                <div
                  key={`${d.timeline}-${d.item_name}-${idx}`}
                  className="rounded-xl border border-sage-200 bg-sage-50/40 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-olive-900">
                      {d.item_name}{' '}
                      <span className="font-normal text-sage-600">({d.timeline})</span>
                    </span>
                    <span className="rounded-md bg-olive-700 px-2 py-0.5 font-bold text-white">
                      Prep {d.recommended_prep_qty}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-sage-600">
                    <span>
                      Demand: {d.predicted_demand_lower}–{d.predicted_demand_upper} (central{' '}
                      {d.predicted_demand_central})
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-saffron-700">
                      <ShieldCheck className="h-3 w-3" />
                      {d.prep_strategy}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
