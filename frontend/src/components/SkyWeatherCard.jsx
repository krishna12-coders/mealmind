import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Cloud,
  CloudRain,
  Droplets,
  Moon,
  ShieldAlert,
  Sun,
  Sunrise,
  Sunset,
  ThermometerSun,
  Wind,
} from 'lucide-react';

function getTimeOfDay(dateObj) {
  const hour = dateObj.getHours();
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Day';
  if (hour >= 17 && hour < 19) return 'Evening';
  return 'Night';
}

function getFoodDegradationProfile(weather) {
  const temp = Number(weather?.temperature ?? 27);
  const humidity = Number(weather?.humidity ?? (weather?.precipitation > 1 ? 82 : 58));
  const precip = Number(weather?.precipitation ?? 0);

  let score = 0;
  if (temp >= 32) score += 45;
  else if (temp >= 27) score += 28;
  else if (temp >= 22) score += 15;
  else score += 6;

  if (humidity >= 80) score += 40;
  else if (humidity >= 65) score += 24;
  else score += 10;

  if (precip >= 3) score += 15;

  let riskLabel = 'Low Risk';
  let riskBadge = 'bg-emerald-100 text-emerald-800 border-emerald-200';
  let shelfTip = 'Cool & stable conditions — standard 4-hr hot-hold & dry storage safe.';

  if (score >= 65) {
    riskLabel = 'High Spoilage Risk';
    riskBadge = 'bg-rose-100 text-rose-800 border-rose-200';
    shelfTip =
      'Warm & humid: keep dairy, paneer & chutneys chilled (<5°C); cook crispy snacks in smaller batches.';
  } else if (score >= 40) {
    riskLabel = 'Moderate Risk';
    riskBadge = 'bg-amber-100 text-amber-800 border-amber-200';
    shelfTip =
      'Moderate heat/moisture: cover gravies, avoid early-morning bulk prep of milk & curd items.';
  }

  const moistureNote =
    humidity >= 75
      ? 'High moisture — crisp items (samosa/pakora) soften fast'
      : humidity >= 55
      ? 'Balanced humidity — normal crispness retention'
      : 'Dry air — cover rotis/rice to prevent drying';

  const thermalNote =
    temp >= 30
      ? 'Bacterial danger zone — 2 hr counter limit for dairy/curries'
      : temp >= 24
      ? 'Warm ambient — monitor afternoon leftovers closely'
      : 'Cool ambient — slower microbial degradation';

  return {
    humidity: Math.round(humidity),
    score: Math.min(100, score),
    riskLabel,
    riskBadge,
    shelfTip,
    moistureNote,
    thermalNote,
  };
}

export function SkyWeatherCard({
  cityLabel,
  targetDate,
  weather,
  holidayInfo,
  locationSource,
  cityInput,
  rainAlertMm,
  weatherLoading,
  onRefresh,
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const period = getTimeOfDay(now);
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const isRainy = (weather?.precipitation ?? 0) > 0.5;
  const isNight = period === 'Night';
  const isEvening = period === 'Evening';
  const isMorning = period === 'Morning';
  const deg = getFoodDegradationProfile(weather);

  let skyGradient = 'from-sky-300 via-sky-100 to-amber-100 text-[#2a1215]';
  let darkText = false;

  if (isRainy) {
    skyGradient = 'from-slate-800 via-slate-700 to-sky-900 text-white';
    darkText = true;
  } else if (isNight) {
    skyGradient = 'from-[#0f172a] via-[#1e1b4b] to-[#2b1322] text-white';
    darkText = true;
  } else if (isEvening) {
    skyGradient = 'from-[#3b1c2a] via-[#6e2d2c] to-[#b45d05] text-white';
    darkText = true;
  } else if (isMorning) {
    skyGradient =
      'from-amber-200 via-orange-100 to-sky-200 text-[#2a1215] dark:from-[#3d201c] dark:via-[#522b21] dark:to-[#1e293b] dark:text-[#fbf3ea]';
  } else {
    skyGradient =
      'from-sky-200 via-sky-100 to-amber-100 text-[#2a1215] dark:from-[#172542] dark:via-[#261a2c] dark:to-[#3f2214] dark:text-[#fbf3ea]';
  }

  const PeriodIcon = isRainy
    ? CloudRain
    : isNight
    ? Moon
    : isEvening
    ? Sunset
    : isMorning
    ? Sunrise
    : Sun;

  const cloudPrimary = darkText
    ? 'bg-slate-300/35'
    : 'bg-sky-50/85 dark:bg-slate-300/25';
  const cloudSecondary = darkText
    ? 'bg-slate-200/25'
    : 'bg-sky-50/75 dark:bg-slate-300/20';

  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-sage-200 bg-white shadow-2xs">
      {/* Animated Sky Motion Header (Day / Morning / Evening / Night) */}
      <div className={`relative h-36 w-full overflow-hidden bg-gradient-to-br p-4 ${skyGradient}`}>
        {/* Top Meta + Live Clock */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div>
            <div
              className={`text-[11px] font-bold uppercase tracking-wider ${
                darkText ? 'text-amber-100/90' : 'text-[#2a1215]/80 dark:text-amber-100/90'
              }`}
            >
              {cityLabel} • {targetDate}
            </div>
            <div
              className={`mt-0.5 text-[11px] font-semibold ${
                darkText ? 'text-sky-100/90' : 'text-[#593b31] dark:text-amber-200/90'
              }`}
            >
              {timeStr} • {period}
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              darkText
                ? 'bg-black/25 text-amber-200'
                : 'bg-black/10 text-[#2a1215] dark:bg-black/30 dark:text-amber-200'
            }`}
          >
            <PeriodIcon className="h-3.5 w-3.5" />
            {isRainy ? 'Rainy' : period}
          </span>
        </div>

        {/* Celestial Body: Moon + Stars at Night, Sun in Morning/Day/Evening */}
        {!isRainy && isNight ? (
          <>
            {[
              { top: '34%', left: '16%', delay: 0 },
              { top: '24%', left: '44%', delay: 0.6 },
              { top: '46%', left: '62%', delay: 1.1 },
              { top: '28%', left: '72%', delay: 0.3 },
            ].map((s, idx) => (
              <motion.span
                key={idx}
                animate={{ opacity: [0.3, 1, 0.3], scale: [0.9, 1.25, 0.9] }}
                transition={{ duration: 2.6, repeat: Infinity, delay: s.delay }}
                style={{ top: s.top, left: s.left }}
                className="pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-amber-100 shadow-[0_0_6px_rgba(254,243,199,0.9)]"
              />
            ))}
            <motion.div
              animate={{ scale: [1, 1.05, 1] }}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute right-6 top-11 h-11 w-11 rounded-full bg-gradient-to-br from-amber-100 to-slate-200 opacity-95 shadow-[0_0_24px_rgba(254,243,199,0.55)]"
            />
          </>
        ) : !isRainy ? (
          <motion.div
            animate={{ scale: [1, 1.08, 1], rotate: [0, 360] }}
            transition={{
              scale: { duration: 4, repeat: Infinity, ease: 'easeInOut' },
              rotate: { duration: 28, repeat: Infinity, ease: 'linear' },
            }}
            className={`pointer-events-none absolute right-6 ${
              isEvening ? 'top-14' : isMorning ? 'top-12' : 'top-9'
            } h-12 w-12 rounded-full ${
              isEvening
                ? 'bg-gradient-to-br from-amber-300 to-rose-500 shadow-[0_0_28px_rgba(244,63,94,0.6)]'
                : 'bg-gradient-to-br from-amber-300 to-orange-400 shadow-[0_0_28px_rgba(251,191,36,0.75)]'
            } opacity-90`}
          />
        ) : null}

        {/* Drifting Clouds */}
        <motion.div
          animate={{ x: [-18, 36, -18] }}
          transition={{ duration: 15, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute left-6 top-12"
        >
          <div className={`h-5 w-16 rounded-full ${cloudPrimary}`} />
          <div className={`-mt-3.5 ml-3 h-5 w-10 rounded-full ${cloudSecondary}`} />
        </motion.div>

        <motion.div
          animate={{ x: [22, -26, 22] }}
          transition={{ duration: 19, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute right-14 top-16"
        >
          <div className={`h-4 w-14 rounded-full ${cloudSecondary}`} />
        </motion.div>

        {/* Falling Rain Streaks */}
        {isRainy && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-10 overflow-hidden">
            {[12, 26, 42, 58, 72, 86].map((leftPct, i) => (
              <motion.span
                key={leftPct}
                initial={{ y: -10, opacity: 0 }}
                animate={{ y: 105, opacity: [0, 0.85, 0] }}
                transition={{
                  duration: 0.9 + (i % 3) * 0.2,
                  repeat: Infinity,
                  delay: i * 0.14,
                  ease: 'linear',
                }}
                style={{ left: `${leftPct}%` }}
                className="absolute top-0 h-4 w-0.5 rounded-full bg-sky-200/80"
              />
            ))}
          </div>
        )}

        {/* Temperature & Condition */}
        {weather && (
          <div className="relative z-10 mt-7 flex items-end justify-between">
            <div>
              <div className="text-3xl font-extrabold leading-none tracking-tight">
                {weather.temperature}°C
              </div>
              <div
                className={`mt-1 text-xs font-semibold ${
                  darkText ? 'text-amber-100' : 'text-[#4d101f] dark:text-amber-200'
                }`}
              >
                {weather.condition} • {weather.precipitation} mm rain
              </div>
            </div>
            {weather.temp_min != null && weather.temp_max != null && (
              <span
                className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                  darkText
                    ? 'bg-black/30 text-amber-100'
                    : 'bg-black/10 text-[#2a1215] dark:bg-black/35 dark:text-amber-100'
                }`}
              >
                {weather.temp_min}°–{weather.temp_max}°C
              </span>
            )}
          </div>
        )}
      </div>

      {/* Body: Humidity & Food Degradation Factors */}
      {weather ? (
        <div className="flex flex-1 flex-col justify-between space-y-3 p-4">
          <div className="grid grid-cols-2 gap-2">
            {/* Visual Humidity Meter (Green <=55%, Yellow 56-74%, Red >=75%) */}
            {(() => {
              const h = deg.humidity;
              const isRed = h >= 75;
              const isYellow = h >= 56 && h < 75;
              const zoneColor = isRed ? '#e11d48' : isYellow ? '#eab308' : '#16a34a';
              const zoneLabel = isRed ? 'High (Red)' : isYellow ? 'Moderate (Yellow)' : 'Safe (Green)';
              const boxTone = isRed
                ? 'border-rose-200 bg-rose-50/70'
                : isYellow
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-emerald-200 bg-emerald-50/70';
              const textTone = isRed
                ? 'text-rose-800'
                : isYellow
                ? 'text-amber-800'
                : 'text-emerald-800';

              return (
                <div className={`rounded-xl border px-3 py-2 ${boxTone}`}>
                  <div className={`flex items-center justify-between gap-1 text-[11px] font-semibold ${textTone}`}>
                    <span className="flex items-center gap-1">
                      <Droplets className="h-3.5 w-3.5" style={{ color: zoneColor }} />
                      Humidity
                    </span>
                    <span className="text-[10px] font-bold">{zoneLabel}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <svg viewBox="0 0 64 36" className="h-7 w-12 shrink-0 overflow-visible">
                      <path
                        d="M 6 32 A 26 26 0 0 1 58 32"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="6"
                        strokeLinecap="round"
                        className="text-sage-200"
                      />
                      <motion.path
                        d="M 6 32 A 26 26 0 0 1 58 32"
                        fill="none"
                        stroke={zoneColor}
                        strokeWidth="6"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: Math.min(1, Math.max(0.05, h / 100)) }}
                        transition={{ duration: 0.7, ease: 'easeOut' }}
                      />
                    </svg>
                    <div className={`text-base font-bold ${textTone}`}>{h}%</div>
                  </div>
                  {/* Number-wise Proportional 3-Zone Scale: Green (0-55) | Yellow (56-74) | Red (75-100) */}
                  <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full">
                    <div className="flex h-full w-full">
                      <div className="h-full w-[55%] bg-emerald-500/85" />
                      <div className="h-full w-[20%] bg-amber-400/90" />
                      <div className="h-full w-[25%] bg-rose-500/85" />
                    </div>
                    <motion.span
                      initial={{ left: '0%' }}
                      animate={{ left: `${Math.min(97, Math.max(3, h))}%` }}
                      transition={{ duration: 0.6, ease: 'easeOut' }}
                      style={{ transform: 'translateX(-50%)' }}
                      title={`Humidity: ${h}%`}
                      className="absolute top-0 h-2.5 w-2 rounded-full bg-white ring-2 ring-[#2a1215] shadow-xs"
                    />
                  </div>
                  <div className="relative mt-1 h-3.5 w-full text-[9px] font-semibold text-sage-600">
                    <span className="absolute left-0">0%</span>
                    <span className="absolute left-[55%] -translate-x-1/2">55</span>
                    <span className="absolute left-[75%] -translate-x-1/2">75</span>
                    <span className="absolute right-0">100%</span>
                  </div>
                </div>
              );
            })()}
            <div className="flex flex-col justify-between rounded-xl border border-sage-200 bg-sage-50/70 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sage-700">
                <Wind className="h-3.5 w-3.5 text-olive-700" />
                Wind / Cloud
              </div>
              <div className="mt-0.5 text-sm font-bold text-olive-900">
                {weather.wind_speed != null
                  ? `${weather.wind_speed} km/h`
                  : `${weather.cloud_cover}% cloud`}
              </div>
              <div className="text-[10px] font-medium text-sage-600">
                Cloud cover: {weather.cloud_cover ?? 0}%
              </div>
            </div>
          </div>

          {/* Food Degradation & Spoilage Risk */}
          <div className="rounded-xl border border-sage-200 bg-[#fffdf9] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-olive-800">
                <ShieldAlert className="h-3.5 w-3.5 text-[#631729]" />
                Food Degradation Factors
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${deg.riskBadge}`}>
                {deg.riskLabel}
              </span>
            </div>

            <div className="mt-2 space-y-1.5 text-[11px] text-sage-700">
              <div className="flex items-start gap-1.5">
                <ThermometerSun className="mt-0.5 h-3.5 w-3.5 shrink-0 text-saffron-600" />
                <span>{deg.thermalNote}</span>
              </div>
              <div className="flex items-start gap-1.5">
                <Droplets className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span>{deg.moistureNote}</span>
              </div>
            </div>

            <div className="mt-2 rounded-lg bg-sage-50 px-2.5 py-1.5 text-[11px] font-medium text-olive-900">
              {deg.shelfTip}
            </div>
          </div>

          {/* Alerts + Source Footer */}
          <div className="space-y-1.5">
            {weather.precipitation >= rainAlertMm && (
              <div className="rounded-lg border border-saffron-200 bg-saffron-50 px-2.5 py-1.5 text-[11px] font-semibold text-saffron-700">
                Rain Alert: {weather.precipitation} mm expected — boost hot snacks &amp; chai prep.
              </div>
            )}
            {weather.warning && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                {weather.warning}
              </div>
            )}
            {locationSource === 'fallback' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                City &quot;{cityInput}&quot; not found; using Mumbai coordinates.
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-block rounded-md bg-sage-100 px-2 py-0.5 text-[11px] font-semibold text-sage-700">
                  {weather.source}
                </span>
                {holidayInfo?.is_holiday && (
                  <span className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    Holiday: {holidayInfo.holiday_name}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onRefresh}
                disabled={weatherLoading}
                className="text-[11px] font-semibold text-olive-700 underline hover:text-olive-900 disabled:opacity-50"
              >
                {weatherLoading ? 'Refreshing...' : 'Refresh'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 text-sm text-sage-600">
          Select a date to load weather &amp; spoilage factors.
        </div>
      )}
    </div>
  );
}
