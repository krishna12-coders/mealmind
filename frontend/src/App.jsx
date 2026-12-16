import { useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Bot,
  Building2,
  Calendar,
  CheckCircle2,
  ChefHat,
  Clock,
  CloudRain,
  Coffee,
  Compass,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Leaf,
  Loader2,
  LogOut,
  Menu,
  Minus,
  Moon,
  Package,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Share2,
  ShoppingBasket,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Utensils,
  X,
} from 'lucide-react';
import { api } from './api';
import { auth } from './firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import TrendChart from './components/TrendChart';
import OnboardingFlow from './components/OnboardingFlow';
import ProfileSection from './components/ProfileSection';
import SettingsSection from './components/SettingsSection';
import { HandoverSection } from './components/HandoverSection';
import { InlinePrepCalendar } from './components/InlinePrepCalendar';
import { SkyWeatherCard } from './components/SkyWeatherCard';
import CopilotPanel from './components/CopilotPanel';
import IntelligenceSection from './components/IntelligenceSection';
import InventoryWastageSection from './components/InventoryWastageSection';
import BranchesCombosSection from './components/BranchesCombosSection';

const TABS = [
  { id: 'forecast', path: '/plan', label: 'Forecast Plan', icon: ChefHat },
  { id: 'intelligence', path: '/intelligence', label: 'Climate & Prep', icon: Compass },
  { id: 'inventory', path: '/inventory', label: 'Inventory & Waste', icon: Package },
  { id: 'branches', path: '/branches', label: 'Branches & Menu', icon: Building2 },
  { id: 'timelines', path: '/timelines', label: '4 Timelines', icon: Clock },
  { id: 'upload', path: '/upload', label: 'CSV & Sales', icon: FileSpreadsheet },
  { id: 'performance', path: '/performance', label: 'Performance', icon: Activity },
  { id: 'handover', path: '/handover', label: 'Handover', icon: ArrowLeftRight },
  { id: 'profile', path: '/profile', label: 'Profile', icon: User },
  { id: 'settings', path: '/settings', label: 'Settings', icon: Settings },
];

const DEFAULT_SETTINGS = {
  theme: 'light',
  defaultBufferPct: 10,
  defaultModelMode: 'auto',
  roundingStep: 1,
  autoHoliday: true,
  useLiveWeather: true,
  rainAlertMm: 5,
};

const TIMELINE_META = {
  Breakfast: { icon: Sunrise, badge: 'bg-saffron-100 text-saffron-700', border: 'border-sage-200' },
  Lunch: { icon: Sun, badge: 'bg-olive-100 text-olive-800', border: 'border-sage-200' },
  Snack: { icon: Coffee, badge: 'bg-saffron-50 text-saffron-700 ring-1 ring-saffron-200', border: 'border-sage-200' },
  Dinner: { icon: Moon, badge: 'bg-sage-100 text-olive-900', border: 'border-sage-200' },
};

const TAB_TRANSITION = { duration: 0.16, ease: 'easeOut' };

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(() => {
    try {
      const saved = localStorage.getItem('mealmind_profile');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [draftAuth, setDraftAuth] = useState(null);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [dashboard, setDashboard] = useState(null);
  const [previousDay, setPreviousDay] = useState(null);
  const [timelines, setTimelines] = useState([]);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('mealmind_settings');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [targetDate, setTargetDate] = useState('');
  const [city, setCity] = useState(() => profile?.canteen?.city || 'Mumbai');
  const [countryCode, setCountryCode] = useState(() => profile?.canteen?.countryCode || 'IN');
  const [safetyBufferPct, setSafetyBufferPct] = useState(() => settings.defaultBufferPct);
  const [isHoliday, setIsHoliday] = useState(false);
  const [modelMode, setModelMode] = useState(() => settings.defaultModelMode);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [editedApproved, setEditedApproved] = useState({});
  const [selectedSlotFilter, setSelectedSlotFilter] = useState('All');
  const [chartType, setChartType] = useState('line');
  const [seriesFilter, setSeriesFilter] = useState('both');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadModal, setUploadModal] = useState(null); // { stage: 'confirm' | 'uploading' | 'success' | 'error', file?, form?, data?, error? }
  const [actualForm, setActualForm] = useState({
    date: '',
    timeline: 'Lunch',
    item_name: '',
    actual_quantity: '',
    prepared_quantity: '',
  });
  const [activeRole, setActiveRole] = useState(() => localStorage.getItem('mealmind_role') || 'Manager');
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [trainingModel, setTrainingModel] = useState(false);
  const [trainStats, setTrainStats] = useState(null);
  const [seasonalData, setSeasonalData] = useState(null);
  const [branches, setBranches] = useState([]);
  const [activeBranchId, setActiveBranchId] = useState(() => {
    const saved = Number(localStorage.getItem('mealmind_branch_id'));
    return Number.isFinite(saved) && saved > 0 ? saved : 1;
  });
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [evalMetrics, setEvalMetrics] = useState(null);
  const [recentSales, setRecentSales] = useState([]);
  const [salesDateFilter, setSalesDateFilter] = useState('');
  const [salesEdits, setSalesEdits] = useState({});
  const [loadingSales, setLoadingSales] = useState(false);
  const [eventTag, setEventTag] = useState('Normal Day');
  const [csvUploadMode, setCsvUploadMode] = useState('merge'); // 'merge' | 'overwrite'
  const [autoBufferReport, setAutoBufferReport] = useState(null);
  const [autoBufferLoading, setAutoBufferLoading] = useState(false);
  const [shopHours, setShopHours] = useState({
    opening_time: '06:30',
    closing_time: '23:00',
    auto_buffer_start: '00:00',
    auto_buffer_end: '04:00',
  });
  const [showBufferTimeEdit, setShowBufferTimeEdit] = useState(false);
  const [postCloseReport, setPostCloseReport] = useState(null);
  const [postCloseLoading, setPostCloseLoading] = useState(false);

  async function loadShopAndPostClose(force = false) {
    try {
      setPostCloseLoading(true);
      const [hrs, rep] = await Promise.all([
        api.getShopHours(activeBranchId),
        api.getPostCloseReport(activeBranchId, force),
      ]);
      setShopHours(hrs);
      setPostCloseReport(rep);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setPostCloseLoading(false);
    }
  }

  async function handleSaveShopHours(e) {
    if (e?.preventDefault) e.preventDefault();
    try {
      setErrorMsg(null);
      const res = await api.saveShopHours({
        branch_id: activeBranchId,
        opening_time: shopHours.opening_time || '06:30',
        closing_time: shopHours.closing_time || '23:00',
        auto_buffer_start: shopHours.auto_buffer_start || '00:00',
        auto_buffer_end: shopHours.auto_buffer_end || '04:00',
      });
      setShopHours(res);
      setShowBufferTimeEdit(false);
      setStatusMsg(res.message || 'Shop & Auto-Buffer timings saved.');
      await loadShopAndPostClose(false);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleRunAutoBuffer() {
    try {
      setAutoBufferLoading(true);
      setErrorMsg(null);
      const res = await api.runAutoBuffer(activeBranchId);
      setAutoBufferReport(res);
      handleBufferChange(res.recommended_avg_buffer_pct ?? 10);
      setStatusMsg(res.message || 'Auto-buffer updated from previous day report.');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setAutoBufferLoading(false);
    }
  }
  const [customHolidays, setCustomHolidays] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('mealmind_custom_holidays') || '{}');
    } catch {
      return {};
    }
  });

  function handleAddCustomHoliday(dateStr, name) {
    setCustomHolidays((prev) => {
      const next = { ...prev, [dateStr]: name };
      localStorage.setItem('mealmind_custom_holidays', JSON.stringify(next));
      return next;
    });
    setStatusMsg(`Added custom holiday "${name}" on ${dateStr}.`);
    if (dateStr === targetDate) {
      setIsHoliday(true);
      runForecast(dateStr, safetyBufferPct, true, modelMode, eventTag);
    }
  }

  function handleRemoveCustomHoliday(dateStr) {
    setCustomHolidays((prev) => {
      const next = { ...prev };
      delete next[dateStr];
      localStorage.setItem('mealmind_custom_holidays', JSON.stringify(next));
      return next;
    });
    setStatusMsg(`Removed custom holiday on ${dateStr}.`);
    if (dateStr === targetDate) {
      setIsHoliday(false);
      runForecast(dateStr, safetyBufferPct, false, modelMode, eventTag);
    }
  }
  const [groceryData, setGroceryData] = useState(null);
  const [groceryLoading, setGroceryLoading] = useState(false);
  const [showGroceryModal, setShowGroceryModal] = useState(false);

  async function handleGenerateGroceryList(forceRecalc = false) {
    if (!forecast?.items?.length) return;
    try {
      setGroceryLoading(true);
      setErrorMsg(null);
      const items = forecast.items.map((it) => ({
        item_name: it.item_name,
        approved_quantity: Number(
          editedApproved[`${it.timeline}::${it.item_name}`] ?? it.recommended_quantity
        ),
      }));
      const res = await api.getGroceryList({
        target_date: forecast.target_date || targetDate,
        branch_id: activeBranchId,
        force_recalculate: Boolean(forceRecalc),
        items,
      });
      setGroceryData(res);
      setShowGroceryModal(true);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setGroceryLoading(false);
    }
  }

  async function handleSaveGroceryList() {
    if (!groceryData?.ingredients?.length) return;
    try {
      setGroceryLoading(true);
      setErrorMsg(null);
      const res = await api.saveGroceryList({
        target_date: groceryData.target_date,
        branch_id: activeBranchId,
        total_portions: groceryData.total_portions || 0,
        ingredients: groceryData.ingredients.map((ing) => ({
          name: ing.name,
          quantity: Number(ing.quantity || 0),
          unit: ing.unit,
          category: ing.category || 'General',
        })),
      });
      setGroceryData(res);
      setStatusMsg(res.message || 'Grocery list saved permanently.');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setGroceryLoading(false);
    }
  }

  async function handleCopyGroceryList() {
    if (!groceryData?.ingredients?.length) return;
    const lines = groceryData.ingredients.map(
      (ing) => `• ${ing.name}: ${ing.quantity} ${ing.unit} (${ing.category})`
    );
    const text = `MealMind Grocery List (${groceryData.target_date})\nFor ${groceryData.total_portions} total portions\n\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      setStatusMsg('Grocery list copied to clipboard — ready for bazaar/vendor!');
    } catch {
      setErrorMsg('Could not copy grocery list.');
    }
  }

  function handleRoleChange(nextRole) {
    setActiveRole(nextRole);
    localStorage.setItem('mealmind_role', nextRole);
    setStatusMsg(`Switched to ${nextRole} view.`);
  }

  async function loadRecentSales(dateFilterVal = salesDateFilter) {
    try {
      setLoadingSales(true);
      const data = await api.getRecentSales(40, dateFilterVal);
      setRecentSales(data.rows || []);
      const edits = {};
      (data.rows || []).forEach((r) => {
        const k = `${r.date}::${r.timeline}::${r.item_name}`;
        edits[k] = {
          actual_quantity: r.actual_quantity,
          prepared_quantity: r.prepared_quantity ?? '',
        };
      });
      setSalesEdits(edits);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoadingSales(false);
    }
  }

  async function handleTrainModel() {
    try {
      setTrainingModel(true);
      setErrorMsg(null);
      const res = await api.trainModel();
      setTrainStats(res);
      setStatusMsg(
        `AI retrained on ${res.trained_rows} rows in ${res.duration_ms}ms (avg gap ±${res.rf_mae ?? 'N/A'} plates).`
      );
      const dash = await api.getDashboard();
      setDashboard(dash);
      if (targetDate) {
        await runForecast(targetDate, safetyBufferPct, isHoliday, modelMode);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setTrainingModel(false);
    }
  }

  async function handleSharePlan(customText) {
    let text = customText;
    if (!text) {
      const lines = (forecast?.items || []).map((it) => {
        const key = `${it.timeline}::${it.item_name}`;
        const qty = Number(editedApproved[key] ?? it.recommended_quantity);
        return `• [${it.timeline}] ${it.item_name}: ${qty} portions`;
      });
      text = `MealMind Prep Plan (${forecast?.target_date || targetDate})\nCanteen: ${
        profile?.canteen?.canteenName || 'Demo Canteen'
      }\nTotal Planned: ${totalApprovedPortions} portions\n\n${lines.join('\n')}`;
    }

    try {
      if (navigator.share) {
        await navigator.share({
          title: `MealMind Plan — ${forecast?.target_date || targetDate}`,
          text,
        });
        setStatusMsg('Prep plan shared.');
        return;
      }
    } catch {
      // Fall back to clipboard copy if user cancels or share fails
    }

    try {
      await navigator.clipboard.writeText(text);
      setStatusMsg('Prep plan summary copied to clipboard — ready to paste in WhatsApp/Email.');
    } catch {
      setErrorMsg('Could not copy summary automatically.');
    }
  }

  async function handleInstallApp() {
    if (!installPromptEvent) return;
    installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') {
      setStatusMsg('MealMind installed as an app!');
      setInstallPromptEvent(null);
    }
  }

  async function handleSaveSalesRow(row) {
    const k = `${row.date}::${row.timeline}::${row.item_name}`;
    const ed = salesEdits[k] || {};
    try {
      setErrorMsg(null);
      await api.recordActuals([
        {
          date: row.date,
          timeline: row.timeline,
          item_name: row.item_name,
          actual_quantity: Number(ed.actual_quantity ?? row.actual_quantity),
          prepared_quantity:
            ed.prepared_quantity !== '' && ed.prepared_quantity !== null
              ? Number(ed.prepared_quantity)
              : null,
        },
      ]);
      setStatusMsg(`Updated ${row.item_name} (${row.date} · ${row.timeline}).`);
      await loadAll(targetDate);
      await loadRecentSales();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteSalesRow(row) {
    try {
      setErrorMsg(null);
      await api.deleteSalesRecord(row.date, row.timeline, row.item_name);
      setStatusMsg(`Deleted ${row.item_name} (${row.date} · ${row.timeline}).`);
      await loadRecentSales();
      await loadAll(targetDate);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function loadBranches() {
    try {
      const res = await api.getBranches(false);
      setBranches(res.branches || []);
    } catch {
      // ignore if branches endpoint not yet populated
    }
  }

  function handleSelectBranch(branchId) {
    const nextId = Number(branchId) || 1;
    setActiveBranchId(nextId);
    localStorage.setItem('mealmind_branch_id', String(nextId));
    loadAll(targetDate, nextId);
  }

  async function loadAll(preferredDate, branchOverride) {
    const branchId = branchOverride ?? activeBranchId;
    try {
      setLoading(true);
      setErrorMsg(null);
      const [dashData, prevData, tlData] = await Promise.all([
        api.getDashboard(branchId),
        api.getPreviousDay(undefined, branchId),
        api.getTimelines(),
      ]);
      setDashboard(dashData);
      setPreviousDay(prevData);
      setTimelines(tlData.timelines || []);
      loadBranches();
      api
        .getModelEvaluation({ branchId })
        .then(setEvalMetrics)
        .catch(() => {});

      const nextTarget = preferredDate || dashData?.stats?.default_target_date || '2026-12-05';
      setTargetDate(nextTarget);
      if (prevData?.date) {
        setActualForm((f) => ({ ...f, date: f.date || prevData.date }));
      }
      await runForecast(nextTarget, safetyBufferPct, isHoliday, modelMode, eventTag, branchId);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function runForecast(
    dateStr,
    bufferVal,
    holidayVal,
    modeVal,
    eventVal = eventTag,
    branchOverride
  ) {
    if (!dateStr) return;
    const branchId = branchOverride ?? activeBranchId;
    try {
      setErrorMsg(null);
      const payload = {
        target_date: dateStr,
        branch_id: branchId,
        city: city || 'Mumbai',
        country_code: countryCode || 'IN',
        auto_holiday: settings.autoHoliday,
        use_live_weather: settings.useLiveWeather,
        rounding_step: Number(settings.roundingStep || 1),
        safety_buffer_pct: Number(bufferVal),
        is_holiday: holidayVal ? 1 : 0,
        model_mode: modeVal,
        event_tag: eventVal || 'Normal Day',
        stockout_aware: true,
      };
      const res = await api.generateForecast(payload);
      setForecast(res);
      const initialEdits = {};
      (res.items || []).forEach((item) => {
        initialEdits[`${item.timeline}::${item.item_name}`] = item.approved_quantity;
      });
      setEditedApproved(initialEdits);
      api
        .getSeasonalSuggestions(
          dateStr,
          res?.weather?.temperature_max ?? 28,
          res?.weather?.precipitation_mm ?? 0
        )
        .then(setSeasonalData)
        .catch(() => {});
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  useEffect(() => {
    loadAll();
    loadRecentSales();
    loadShopAndPostClose(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredForecastItems = useMemo(() => {
    const items = forecast?.items || [];
    if (selectedSlotFilter === 'All') return items;
    return items.filter((i) => i.timeline === selectedSlotFilter);
  }, [forecast, selectedSlotFilter]);

  const totalApprovedPortions = useMemo(() => {
    return (forecast?.items || []).reduce((sum, item) => {
      const key = `${item.timeline}::${item.item_name}`;
      return sum + Number(editedApproved[key] ?? item.recommended_quantity);
    }, 0);
  }, [forecast, editedApproved]);

  const knownItemNames = useMemo(() => {
    const set = new Set((forecast?.items || []).map((i) => i.item_name));
    return Array.from(set).sort();
  }, [forecast]);

  function adjustApproved(key, delta) {
    setEditedApproved((prev) => ({
      ...prev,
      [key]: Math.max(0, Number(prev[key] ?? 0) + delta),
    }));
  }

  function getRuleEstimate(item) {
    const prevSlot = (previousDay?.timelines || []).find((tl) => tl.name === item.timeline);
    const prevItem = (prevSlot?.items || []).find((pi) => pi.item_name === item.item_name);
    const prepQty = Math.round(Number(prevItem?.prepared_quantity ?? item.recent_avg ?? 50));
    const soldQty = Math.round(Number(prevItem?.actual_quantity ?? item.recent_avg ?? 50));
    const tempC = Number(forecast?.weather?.temperature ?? 27.4);
    const isShortage = soldQty > prepQty || Boolean(item.stockout_adjusted);
    const shortAmt = Math.max(
      1,
      soldQty > prepQty ? soldQty - prepQty : Math.round(prepQty * 0.14)
    );
    const trueDemand = prepQty + shortAmt;
    const isDecrease = !isShortage && prepQty > soldQty;
    const weatherAdd = tempC >= 30 ? 2 : 7;
    const estimatedTarget = isShortage
      ? trueDemand + 5
      : isDecrease
      ? soldQty + weatherAdd
      : Math.round(Number(item.central_quantity ?? item.predicted_quantity ?? soldQty));

    return {
      prepQty,
      soldQty,
      tempC,
      isShortage,
      shortAmt,
      trueDemand,
      isDecrease,
      weatherAdd,
      estimatedTarget,
    };
  }

  function handleBufferChange(nextBufferPct) {
    setSafetyBufferPct(nextBufferPct);
    if (!forecast?.items?.length) return;
    const step = Math.max(1, Number(settings.roundingStep || 1));
    const updatedItems = forecast.items.map((item) => {
      const bufferPortions = Math.round(item.predicted_quantity * (nextBufferPct / 100));
      const rawRec = Math.max(0, item.predicted_quantity + bufferPortions);
      const rec = step > 1 ? Math.round(rawRec / step) * step : rawRec;
      return {
        ...item,
        safety_buffer_portions: bufferPortions,
        recommended_quantity: rec,
      };
    });
    setForecast((prev) => (prev ? { ...prev, items: updatedItems } : prev));
    setEditedApproved((prev) => {
      const nextEdits = { ...prev };
      updatedItems.forEach((item) => {
        const key = `${item.timeline}::${item.item_name}`;
        if (!item.is_saved) {
          nextEdits[key] = item.recommended_quantity;
        }
      });
      return nextEdits;
    });
  }

  async function handleRefreshWeather() {
    if (!targetDate) return;
    try {
      setWeatherLoading(true);
      setErrorMsg(null);
      const res = await api.getWeather(targetDate, city);
      setForecast((prev) =>
        prev
          ? { ...prev, weather: res.weather, location: res.location }
          : { target_date: targetDate, weather: res.weather, location: res.location, items: [] }
      );
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setWeatherLoading(false);
    }
  }

  async function handleSaveApproved() {
    if (!forecast?.items?.length) return;
    try {
      setStatusMsg(null);
      setErrorMsg(null);
      const items = forecast.items.map((it) => ({
        timeline: it.timeline,
        item_name: it.item_name,
        predicted_quantity: it.predicted_quantity,
        recommended_quantity: it.recommended_quantity,
        approved_quantity: Number(
          editedApproved[`${it.timeline}::${it.item_name}`] ?? item.recommended_quantity
        ),
        model_used: it.model_used,
      }));
      const res = await api.approvePreparation({
        target_date: forecast.target_date,
        branch_id: activeBranchId,
        items,
      });
      setStatusMsg(`Saved ${res.saved_count} items for ${forecast.target_date}.`);
      await runForecast(targetDate, safetyBufferPct, isHoliday, modelMode);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleSaveTimelines() {
    try {
      setStatusMsg(null);
      setErrorMsg(null);
      const res = await api.updateTimelines(timelines);
      setTimelines(res.timelines);
      setStatusMsg('Timelines updated.');
      const prev = await api.getPreviousDay(previousDay?.date);
      setPreviousDay(prev);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  function handleCsvUpload(e) {
    e.preventDefault();
    if (!selectedFile) return;
    setUploadModal({
      stage: 'confirm',
      file: selectedFile,
      form: e.target,
    });
  }

  async function confirmCsvUpload() {
    if (!uploadModal?.file) return;
    const { file, form } = uploadModal;
    try {
      setUploading(true);
      setUploadModal({ stage: 'uploading', file });
      setStatusMsg(null);
      setErrorMsg(null);
      const res = await api.uploadCsv(file, activeBranchId, csvUploadMode);
      setStatusMsg(`"${res.filename}" (${res.mode === 'overwrite' ? 'overwritten' : 'merged'}, ${res.rows_processed} rows).`);
      setSelectedFile(null);
      form?.reset();
      await loadAll();
      setUploadModal({ stage: 'success', file, data: res });
    } catch (err) {
      setErrorMsg(err.message);
      setUploadModal({ stage: 'error', file, error: err.message });
    } finally {
      setUploading(false);
    }
  }

  async function handleRecordActual(e) {
    e.preventDefault();
    try {
      setStatusMsg(null);
      setErrorMsg(null);
      await api.recordActuals([
        {
          date: actualForm.date,
          timeline: actualForm.timeline,
          item_name: actualForm.item_name.trim(),
          actual_quantity: Number(actualForm.actual_quantity),
          prepared_quantity:
            actualForm.prepared_quantity !== '' ? Number(actualForm.prepared_quantity) : null,
        },
      ]);
      setStatusMsg(`Saved "${actualForm.item_name}" (${actualForm.timeline}).`);
      setActualForm((f) => ({ ...f, item_name: '', actual_quantity: '', prepared_quantity: '' }));
      await loadAll(targetDate);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  function handleOnboardingComplete(newProfile) {
    setProfile(newProfile);
    localStorage.setItem('mealmind_profile', JSON.stringify(newProfile));
    if (newProfile?.canteen?.city) setCity(newProfile.canteen.city);
    if (newProfile?.canteen?.countryCode) setCountryCode(newProfile.canteen.countryCode);
  }

  function handleSaveSettings(nextSettings) {
    setSettings(nextSettings);
    localStorage.setItem('mealmind_settings', JSON.stringify(nextSettings));
    setSafetyBufferPct(nextSettings.defaultBufferPct);
    setModelMode(nextSettings.defaultModelMode);
    if (targetDate) {
      runForecast(targetDate, nextSettings.defaultBufferPct, isHoliday, nextSettings.defaultModelMode);
    }
  }

  function handleResetSettings() {
    handleSaveSettings(DEFAULT_SETTINGS);
    setStatusMsg('Settings reset to defaults.');
  }

  async function handleToggleTimeline(name, nextActive) {
    try {
      const updatedList = timelines.map((t) =>
        t.name === name ? { ...t, active: nextActive ? 1 : 0 } : t
      );
      const res = await api.updateTimelines(updatedList);
      setTimelines(res.timelines);
      setStatusMsg(`${name} slot ${nextActive ? 'enabled' : 'disabled'}.`);
      if (targetDate) {
        await runForecast(targetDate, safetyBufferPct, isHoliday, modelMode);
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleResetSampleData() {
    try {
      setErrorMsg(null);
      const res = await api.resetSampleData();
      setStatusMsg(`${res.message} (${res.total_records} records).`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  const isLoggedIn = Boolean(firebaseUser) || profile?.auth?.mode === 'firebase';

  async function handleSignOut() {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setFirebaseUser(null);
    setDraftAuth(null);
    if (profile) {
      const next = { ...profile, auth: { mode: 'logged_out', name: 'Guest Manager', email: '' } };
      setProfile(next);
      localStorage.setItem('mealmind_profile', JSON.stringify(next));
    }
    navigate('/auth');
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-sage-50 text-olive-800">
        <img src="/logo.png" alt="MealMind" className="h-12 w-auto object-contain" />
        <p className="text-sm font-medium">Checking session...</p>
      </div>
    );
  }

  if (location.pathname === '/') {
    return <Navigate to={isLoggedIn ? '/plan' : '/auth'} replace />;
  }

  if (location.pathname === '/auth') {
    if (isLoggedIn) {
      return <Navigate to="/plan" replace />;
    }
    return (
      <OnboardingFlow
        step="auth"
        initialProfile={{ auth: draftAuth || profile?.auth, canteen: profile?.canteen }}
        onSaveAuth={setDraftAuth}
        onComplete={handleOnboardingComplete}
      />
    );
  }

  if (location.pathname === '/hoteldetails') {
    return (
      <OnboardingFlow
        step="hoteldetails"
        initialProfile={{ auth: draftAuth || profile?.auth, canteen: profile?.canteen }}
        onSaveAuth={setDraftAuth}
        onComplete={handleOnboardingComplete}
      />
    );
  }

  if (loading && !dashboard) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-sage-50 text-olive-800">
        <ChefHat className="h-8 w-8 text-olive-600" />
        <p className="text-sm font-medium">Loading MealMind...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-sage-50 text-olive-900">
      {/* Header */}
      <header className="border-b border-sage-200 bg-[#fffdf9]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-sage-200 bg-white text-olive-900 hover:bg-sage-100 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              title="Reload MealMind"
              className="flex cursor-pointer items-center gap-2.5 rounded-xl pr-1 transition hover:opacity-85 active:scale-95"
            >
              <img
                src="/logo.png"
                alt="MealMind"
                className="h-10 w-auto shrink-0 object-contain sm:h-11"
              />
              <h1 className="text-base font-bold tracking-tight text-olive-900 sm:text-lg">
                MealMind
              </h1>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/hoteldetails')}
                title="Edit Hotel / Canteen Details"
                className="hidden cursor-pointer rounded-md bg-saffron-100 px-2 py-0.5 text-xs font-semibold text-saffron-700 hover:bg-saffron-200/70 sm:inline-block"
              >
                {profile?.canteen?.canteenName || 'Demo Canteen'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {installPromptEvent && (
              <button
                type="button"
                onClick={handleInstallApp}
                title="Install MealMind as App"
                className="inline-flex items-center gap-1.5 rounded-full bg-saffron-500 px-3 py-1 text-xs font-bold text-white shadow-xs hover:bg-saffron-600"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}
            {branches.length > 0 && (
              <select
                aria-label="Active branch"
                value={activeBranchId}
                onChange={(e) => handleSelectBranch(Number(e.target.value))}
                className="hidden rounded-full border border-sage-200 bg-white px-2.5 py-1 text-xs font-semibold text-olive-900 sm:inline-block"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setCopilotOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-olive-700 px-3 py-1 text-xs font-bold text-white shadow-xs transition hover:bg-olive-800"
            >
              <Bot className="h-3.5 w-3.5 text-saffron-300" />
              <span className="hidden sm:inline">AI Copilot</span>
            </button>
            <div className="hidden items-center rounded-full border border-sage-200 bg-sage-50 p-0.5 text-[11px] font-semibold sm:inline-flex">
              {['Manager', 'Owner'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRoleChange(r)}
                  className={`rounded-full px-2.5 py-0.5 transition ${
                    activeRole === r
                      ? 'bg-olive-700 text-white'
                      : 'text-sage-700 hover:text-olive-900'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            {dashboard?.stats && (
              <span className="hidden rounded-full border border-sage-200 bg-sage-50 px-3 py-1 text-xs font-semibold text-olive-800 lg:inline-flex">
                {dashboard.stats.total_days} days • {dashboard.stats.unique_items} dishes
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                handleSaveSettings({
                  ...settings,
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              title="Toggle Light / Dark mode"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sage-200 bg-white text-olive-800 hover:bg-sage-100"
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-4 w-4 text-saffron-500" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title="Open Sign In / Auth screen"
              className="flex max-w-[130px] items-center gap-1.5 rounded-full border border-sage-200 bg-white px-2.5 py-1 text-xs font-semibold text-sage-700 hover:bg-sage-100 hover:text-olive-900 sm:max-w-none sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {profile?.auth?.mode === 'skipped' || !profile ? 'Sign In' : profile?.auth?.name}
              </span>
            </button>
          </div>
        </div>

        <div className="mx-auto hidden max-w-6xl gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6 md:flex">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = location.pathname === tab.path;
            return (
              <button
                key={tab.id}
                onClick={() => navigate(tab.path)}
                className={`relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                  active ? 'text-white' : 'text-sage-700 hover:bg-sage-100 hover:text-olive-900'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeTabPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-olive-700"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Mobile Slide-Over Sidebar (< md) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-olive-900/45 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative z-10 flex h-full w-72 flex-col justify-between border-r border-sage-200 bg-[#fffdf9] p-5 shadow-xl"
            >
              <div>
                <div className="mb-6 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    title="Reload MealMind"
                    className="flex cursor-pointer items-center gap-2.5 text-left transition hover:opacity-85"
                  >
                    <img
                      src="/logo.png"
                      alt="MealMind"
                      className="h-9 w-auto shrink-0 object-contain"
                    />
                    <div>
                      <div className="text-base font-bold text-olive-900">MealMind</div>
                      <div className="text-[11px] font-medium text-saffron-700">
                        {profile?.canteen?.canteenName || 'Demo Canteen'}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-sage-200 text-olive-800 hover:bg-sage-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <nav className="space-y-1">
                  {TABS.map((tab) => {
                    const Icon = tab.icon;
                    const active = location.pathname === tab.path;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          navigate(tab.path);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                          active
                            ? 'bg-olive-700 text-white shadow-xs'
                            : 'text-olive-900 hover:bg-sage-100'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="space-y-2 border-t border-sage-200 pt-4 text-xs">
                {dashboard?.stats && (
                  <div className="rounded-xl bg-sage-50 px-3 py-2 font-medium text-sage-700">
                    {dashboard.stats.total_days} days • {dashboard.stats.unique_items} dishes
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/hoteldetails');
                  }}
                  className="flex w-full items-center justify-center rounded-xl border border-sage-300 bg-white py-2 font-semibold text-olive-900 hover:bg-sage-50"
                >
                  Edit Canteen Info
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleSignOut();
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-saffron-100 py-2 font-bold text-saffron-700 hover:bg-saffron-200/70"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {isLoggedIn ? 'Sign Out / Switch' : 'Sign In with Firebase'}
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <AnimatePresence>
          {statusMsg && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-olive-300 bg-olive-100 px-4 py-2.5 text-sm font-medium text-olive-900"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-olive-700" />
                <span>{statusMsg}</span>
              </div>
              <button onClick={() => setStatusMsg(null)} className="text-olive-700 hover:text-olive-900">
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
          {errorMsg && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-900"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
                <span>{errorMsg}</span>
              </div>
              <button onClick={() => setErrorMsg(null)} className="text-rose-700 hover:text-rose-900">
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* KPI Strip: 2x2 on Phone, 4x1 on Desktop */}
        <div className="mb-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.02 }}
            whileHover={{ y: -3, transition: { duration: 0.15 } }}
            className="rounded-2xl bg-olive-700 p-3.5 text-white shadow-sm transition-shadow hover:shadow-md sm:p-4"
          >
            <div className="truncate text-[11px] font-medium text-olive-100 sm:text-xs">
              Planned ({targetDate})
            </div>
            <div className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
              {totalApprovedPortions}{' '}
              <span className="text-[11px] font-normal text-olive-200 sm:text-xs">portions</span>
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.07 }}
            whileHover={{ y: -3, transition: { duration: 0.15 } }}
            className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-3.5 shadow-2xs transition-all hover:border-saffron-300 hover:shadow-md sm:p-4"
          >
            <div className="truncate text-[11px] font-medium text-sage-600 sm:text-xs">
              Last Day ({previousDay?.date || '—'})
            </div>
            <div className="mt-1 text-xl font-bold text-olive-900 sm:text-2xl">
              {previousDay?.summary?.total_actual ?? 0}{' '}
              <span className="text-[11px] font-normal text-sage-600 sm:text-xs">sold</span>
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.12 }}
            whileHover={{ y: -3, transition: { duration: 0.15 } }}
            className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-3.5 shadow-2xs transition-all hover:border-saffron-300 hover:shadow-md sm:p-4"
          >
            <div className="text-[11px] font-medium text-sage-600 sm:text-xs">Weather</div>
            <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-olive-900 sm:gap-2 sm:text-lg">
              {forecast?.weather?.precipitation > 0.5 ? (
                <CloudRain className="h-4 w-4 shrink-0 text-olive-600 sm:h-5 sm:w-5" />
              ) : (
                <Sun className="h-4 w-4 shrink-0 text-saffron-500 sm:h-5 sm:w-5" />
              )}
              <span className="truncate">
                {forecast?.weather
                  ? `${forecast.weather.temperature}°C • ${forecast.weather.condition}`
                  : '—'}
              </span>
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.17 }}
            whileHover={{ y: -3, transition: { duration: 0.15 } }}
            className="rounded-2xl border border-saffron-200 bg-saffron-50 p-3.5 shadow-2xs transition-all hover:border-saffron-400 hover:shadow-md sm:p-4"
          >
            <div className="text-[11px] font-medium text-saffron-700 sm:text-xs">Avg Prediction Gap</div>
            <div className="mt-1 flex items-center gap-1.5 text-xl font-bold text-olive-900 sm:text-2xl">
              <Sparkles className="h-4 w-4 animate-pulse text-saffron-500" />
              ±{dashboard?.evaluation?.rf_mae ?? dashboard?.evaluation?.baseline_mae ?? '—'}{' '}
              <span className="text-[11px] font-normal text-sage-600 sm:text-xs">plates</span>
            </div>
          </motion.div>
        </div>

        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            {/* /plan */}
            <Route
              path="/plan"
              element={
                <motion.div
                  key="forecast"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={TAB_TRANSITION}
              className="space-y-5"
            >
              {/* 4-Step Product Workflow Strip (Track -> Forecast -> Plan -> Approve) */}
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-sage-200 bg-white p-3 shadow-2xs sm:grid-cols-4">
                {[
                  { step: '01', title: 'Track', desc: 'Sales by item, slot & branch' },
                  { step: '02', title: 'Forecast', desc: 'AI demand & confidence range' },
                  { step: '03', title: 'Plan', desc: 'Buffer, weather & stock limits' },
                  { step: '04', title: 'Approve', desc: 'Manager edits & confirms plan' },
                ].map((wf) => (
                  <div
                    key={wf.step}
                    className="flex items-center gap-2.5 rounded-xl bg-sage-50/70 px-3 py-2"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-olive-700 text-[10px] font-bold text-white">
                      {wf.step}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-olive-900">{wf.title}</div>
                      <div className="truncate text-[10px] text-sage-600">{wf.desc}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <InlinePrepCalendar
                  selectedDate={targetDate}
                  customHolidays={customHolidays}
                  eventTag={eventTag}
                  onEventTagChange={(nextEv) => {
                    setEventTag(nextEv);
                    runForecast(targetDate, safetyBufferPct, isHoliday, modelMode, nextEv);
                  }}
                  onAddCustomHoliday={handleAddCustomHoliday}
                  onRemoveCustomHoliday={handleRemoveCustomHoliday}
                  onSelectDate={(pickedDate, isHol) => {
                    setTargetDate(pickedDate);
                    setIsHoliday(Boolean(isHol));
                    runForecast(pickedDate, safetyBufferPct, Boolean(isHol), modelMode, eventTag);
                  }}
                />

                {/* Weather Card */}
                <SkyWeatherCard
                  cityLabel={forecast?.location?.city || city}
                  targetDate={targetDate}
                  weather={forecast?.weather}
                  holidayInfo={forecast?.holiday_info}
                  locationSource={forecast?.location?.source}
                  cityInput={city}
                  rainAlertMm={settings.rainAlertMm ?? 5}
                  weatherLoading={weatherLoading}
                  onRefresh={handleRefreshWeather}
                />
              </div>

              {/* AI Model Insights Card */}
              {forecast?.ai_summary && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28 }}
                  className="rounded-2xl border border-olive-200 bg-[#fffdf9] p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-olive-700 text-white">
                        <Sparkles className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-olive-700">
                          AI Demand Engine
                        </div>
                        <div className="text-sm font-bold text-olive-900">
                          {forecast.ai_summary.active_engine}
                        </div>
                      </div>
                    </div>
                    {forecast.ai_summary.improvement_pct > 0 && (
                      <span className="rounded-full bg-saffron-100 px-3 py-1 text-xs font-bold text-saffron-700">
                        {forecast.ai_summary.improvement_pct}% more accurate (avg gap ±
                        {forecast.evaluation?.rf_mae} vs ±{forecast.evaluation?.baseline_mae} plates)
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRunAutoBuffer}
                        disabled={autoBufferLoading}
                        title="Customizable Auto-Buffer Logic (+5 on shortage, +2/+7 on leftover)"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-saffron-300 bg-saffron-50 px-3 py-1.5 text-xs font-bold text-saffron-800 transition hover:bg-saffron-100 disabled:opacity-50"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {autoBufferLoading
                          ? 'Analyzing...'
                          : `Auto-Buffer (${shopHours?.auto_buffer_start || '00:00'}–${shopHours?.auto_buffer_end || '04:00'})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowBufferTimeEdit((v) => !v)}
                        className="cursor-pointer rounded-xl border border-sage-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-olive-800 hover:bg-sage-100"
                      >
                        Edit Time
                      </button>
                      <button
                        type="button"
                        onClick={handleTrainModel}
                        disabled={trainingModel}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-olive-300 bg-olive-50 px-3 py-1.5 text-xs font-bold text-olive-800 transition hover:bg-olive-100 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${trainingModel ? 'animate-spin' : ''}`} />
                        {trainingModel ? 'Training AI...' : 'Retrain AI'}
                      </button>
                    </div>
                  </div>
                  {showBufferTimeEdit && (
                    <form
                      onSubmit={handleSaveShopHours}
                      className="mt-3 flex flex-wrap items-end gap-2.5 rounded-xl border border-sage-200 bg-sage-50/70 p-3 text-xs"
                    >
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-olive-800">
                          Auto-Buffer Start
                        </label>
                        <input
                          type="time"
                          value={shopHours.auto_buffer_start || '00:00'}
                          onChange={(e) =>
                            setShopHours((prev) => ({ ...prev, auto_buffer_start: e.target.value }))
                          }
                          className="rounded-lg border border-sage-300 bg-white px-2.5 py-1 text-xs font-semibold text-olive-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-olive-800">
                          Auto-Buffer End
                        </label>
                        <input
                          type="time"
                          value={shopHours.auto_buffer_end || '04:00'}
                          onChange={(e) =>
                            setShopHours((prev) => ({ ...prev, auto_buffer_end: e.target.value }))
                          }
                          className="rounded-lg border border-sage-300 bg-white px-2.5 py-1 text-xs font-semibold text-olive-900"
                        />
                      </div>
                      <button
                        type="submit"
                        className="cursor-pointer rounded-lg bg-olive-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-olive-800"
                      >
                        Save Window
                      </button>
                    </form>
                  )}
                  {autoBufferReport && (
                    <div className="mt-3 rounded-xl border border-saffron-200 bg-saffron-50/70 p-3 text-xs text-olive-900">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          Nightly Auto-Buffer Report ({autoBufferReport.timer_window} • {autoBufferReport.analyzed_date}):
                        </span>
                        <span className="rounded-full bg-olive-700 px-2.5 py-0.5 text-[11px] font-bold text-white">
                          Applied Buffer: +{autoBufferReport.recommended_avg_buffer_pct}% (Manual editable)
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-sage-700">
                        Shortage (+5 rule): <strong>{autoBufferReport.shortage_items}</strong> items • Leftover (+2 rule): <strong>{autoBufferReport.surplus_items}</strong> items • Balanced: <strong>{autoBufferReport.balanced_items}</strong> items
                      </div>
                    </div>
                  )}
                  {trainStats && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-sage-700">
                      <span className="rounded-md bg-sage-100 px-2 py-0.5 font-semibold text-olive-900">
                        Trained {trainStats.trained_rows} rows ({trainStats.unique_dates} days) in {trainStats.duration_ms} ms
                      </span>
                      <span>
                        Selected: <strong className="uppercase">{trainStats.selected_model}</strong>
                      </span>
                    </div>
                  )}

                  {forecast.ai_summary.feature_drivers?.length > 0 && (
                    <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {forecast.ai_summary.feature_drivers.map((drv, idx) => (
                        <motion.div
                          key={drv.name}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, delay: idx * 0.05 }}
                          whileHover={{ y: -2 }}
                          className="rounded-xl border border-sage-200 bg-sage-50/60 px-3 py-2 transition-colors hover:border-saffron-300"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-olive-900">
                            <span>{drv.name}</span>
                            <span className="text-saffron-700">{drv.weight_pct}%</span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-sage-200">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, drv.weight_pct)}%` }}
                              transition={{ duration: 0.55, delay: 0.1 + idx * 0.06, ease: 'easeOut' }}
                              className="h-full rounded-full bg-olive-700"
                            />
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {/* Seasonal & Month Food Suggestions */}
              {seasonalData?.suggestions?.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, delay: 0.06 }}
                  className="rounded-2xl border border-sage-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-saffron-100 text-saffron-700">
                        <Utensils className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-saffron-700">
                          {seasonalData.month} · {seasonalData.season} Menu Suggestions
                        </div>
                        <div className="text-xs text-sage-600">{seasonalData.weather_note}</div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {seasonalData.suggestions.map((sg, idx) => (
                      <motion.div
                        key={sg.timeline}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: idx * 0.05 }}
                        whileHover={{ y: -2 }}
                        className="rounded-xl border border-sage-200 bg-sage-50/50 p-3 transition-all hover:border-saffron-300 hover:shadow-xs"
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wide text-olive-700">
                          {sg.timeline}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-olive-900">{sg.dish}</div>
                        <div className="mt-1 text-xs text-sage-600">{sg.reason}</div>
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* Preparation Sheet */}
              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-sm transition-shadow duration-200 hover:shadow-md">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-sage-100 pb-4">
                  <div className="flex flex-wrap gap-1.5">
                    {['All', 'Breakfast', 'Lunch', 'Snack', 'Dinner'].map((slot) => {
                      const active = selectedSlotFilter === slot;
                      return (
                        <button
                          key={slot}
                          onClick={() => setSelectedSlotFilter(slot)}
                          className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5 ${
                            active
                              ? 'bg-olive-700 text-white shadow-xs'
                              : 'bg-sage-100 text-sage-700 hover:bg-saffron-100 hover:text-olive-900'
                          }`}
                        >
                          {slot === 'All' ? 'All Meals' : slot}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateGroceryList(false)}
                      disabled={groceryLoading}
                      className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-saffron-300 bg-saffron-50 px-3.5 py-2 text-sm font-semibold text-saffron-800 shadow-2xs transition-all duration-150 hover:-translate-y-0.5 hover:bg-saffron-100 hover:shadow-sm disabled:opacity-50"
                    >
                      <ShoppingBasket className="h-4 w-4 text-saffron-700" />
                      {groceryLoading ? 'Calculating...' : 'Grocery List'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSharePlan()}
                      className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-sage-300 bg-white px-3.5 py-2 text-sm font-semibold text-olive-900 shadow-2xs transition-all duration-150 hover:-translate-y-0.5 hover:border-saffron-300 hover:bg-saffron-50/60 hover:shadow-sm"
                    >
                      <Share2 className="h-4 w-4 text-saffron-600" />
                      Share Plan
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      onClick={handleSaveApproved}
                      className="flex cursor-pointer items-center gap-2 rounded-xl bg-olive-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:bg-olive-800 hover:shadow-md"
                    >
                      <Save className="h-4 w-4" />
                      Save Plan
                    </motion.button>
                  </div>
                </div>

                {/* Mobile Cards (< md) */}
                <div className="space-y-3 md:hidden">
                  {filteredForecastItems.map((item) => {
                    const key = `${item.timeline}::${item.item_name}`;
                    const meta = TIMELINE_META[item.timeline] || TIMELINE_META.Lunch;
                    const rule = getRuleEstimate(item);
                    const currentVal = Number(editedApproved[key] ?? item.recommended_quantity);
                    const isEdited = currentVal !== item.recommended_quantity;

                    return (
                      <div
                        key={key}
                        className={`rounded-xl border border-sage-200 p-3.5 transition-all duration-150 hover:border-saffron-300 hover:shadow-sm ${
                          isEdited ? 'bg-olive-50/80' : 'bg-sage-50/40 hover:bg-saffron-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badge}`}
                            >
                              {item.timeline}
                            </span>
                            <div className="mt-1 font-bold text-olive-900">{item.item_name}</div>
                            <div className="text-xs text-sage-600">
                              Avg {item.recent_avg} • Forecast {item.central_quantity ?? item.predicted_quantity}
                              {item.lower_quantity != null && item.upper_quantity != null && (
                                <span className="ml-1 font-semibold text-olive-800">
                                  ({item.lower_quantity}–{item.upper_quantity})
                                </span>
                              )}
                            </div>
                            {item.stockout_adjusted && (
                              <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                <AlertTriangle className="h-3 w-3" />
                                Stockout-adjusted ({item.historical_stockout_rate_pct ?? 0}%)
                              </div>
                            )}
                            {item.ai_reason && (
                              <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-olive-100 px-2 py-0.5 text-[11px] font-semibold text-olive-800">
                                <Sparkles className="h-3 w-3 text-saffron-600" />
                                {item.ai_reason}
                              </div>
                            )}
                          </div>
                          <span className="rounded-lg bg-saffron-100 px-2.5 py-1 text-xs font-bold text-olive-900 ring-1 ring-saffron-200">
                            Rec: {rule.estimatedTarget}
                          </span>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-sage-200/70 pt-2.5">
                          <div className="flex items-center gap-1.5">
                            {isEdited && (
                              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                Edited
                              </span>
                            )}
                            {item.is_saved && !isEdited && (
                              <span className="rounded-md bg-olive-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                                Saved
                              </span>
                            )}
                            {!isEdited && !item.is_saved && (
                              <span className="text-xs font-medium text-sage-600">Approved</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => adjustApproved(key, -1)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-sage-300 bg-white text-olive-800"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={currentVal}
                              onChange={(e) =>
                                setEditedApproved((prev) => ({
                                  ...prev,
                                  [key]: e.target.value,
                                }))
                              }
                              className="w-14 rounded-lg border border-sage-300 bg-white px-2 py-1 text-center text-sm font-bold text-olive-900"
                            />
                            <button
                              type="button"
                              onClick={() => adjustApproved(key, 1)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-sage-300 bg-white text-olive-800"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-sage-200 text-[11px] font-bold uppercase tracking-wider text-sage-600">
                        <th className="py-3 pl-2 pr-4">Slot</th>
                        <th className="py-3 pr-4">Dish</th>
                        <th className="py-3 pr-4">Avg</th>
                        <th className="py-3 pr-4">Forecast</th>
                        <th className="py-3 pr-4">Recommended</th>
                        <th className="py-3 pr-4">Approved</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sage-100">
                      {filteredForecastItems.map((item, idx) => {
                        const key = `${item.timeline}::${item.item_name}`;
                        const meta = TIMELINE_META[item.timeline] || TIMELINE_META.Lunch;
                        const rule = getRuleEstimate(item);
                        const currentVal = Number(editedApproved[key] ?? item.recommended_quantity);
                        const isEdited = currentVal !== item.recommended_quantity;

                        return (
                          <motion.tr
                            key={key}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.25) }}
                            className={`group border-l-2 transition-all duration-150 ${
                              isEdited
                                ? 'border-l-saffron-500 bg-olive-50/80 hover:bg-saffron-50/80'
                                : 'border-l-transparent hover:border-l-[#631729] hover:bg-saffron-50/55'
                            }`}
                          >
                            <td className="py-3 pl-2 pr-4">
                              <span
                                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold transition-transform duration-150 group-hover:scale-105 ${meta.badge}`}
                              >
                                {item.timeline}
                              </span>
                            </td>
                            <td className="py-3 pr-4">
                              <div className="font-semibold text-olive-900 transition-colors duration-150 group-hover:text-[#631729]">
                                {item.item_name}
                              </div>
                              {item.stockout_adjusted && (
                                <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  Stockout-adjusted ({item.historical_stockout_rate_pct ?? 0}%)
                                </span>
                              )}
                              {item.ai_reason && (
                                <div className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-sage-600 transition-colors group-hover:text-olive-800">
                                  <Sparkles className="h-3 w-3 text-saffron-600" />
                                  {item.ai_reason}
                                </div>
                              )}
                              <div className="max-h-0 overflow-hidden opacity-0 transition-all duration-200 group-hover:mt-1.5 group-hover:max-h-32 group-hover:opacity-100">
                                <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-saffron-300 bg-saffron-100/90 px-2.5 py-1.5 text-[11px] font-medium text-olive-900 shadow-2xs">
                                  {rule.isShortage ? (
                                    <span>
                                      <strong className="text-[#631729]">Shortage Rule:</strong>{' '}
                                      Prepared {rule.prepQty}, actual demand should have been{' '}
                                      <strong>{rule.trueDemand}</strong> ({rule.shortAmt} short) → AI adds{' '}
                                      <strong>+5 default</strong> for next day ({rule.estimatedTarget}).
                                    </span>
                                  ) : rule.isDecrease ? (
                                    <span>
                                      <strong className="text-[#631729]">Decrease + Weather Rule:</strong>{' '}
                                      Prepared {rule.prepQty}, Sold <strong>{rule.soldQty}</strong> (
                                      {rule.prepQty - rule.soldQty} less) • Weather{' '}
                                      <strong>{rule.tempC}°C</strong>{' '}
                                      ({rule.tempC >= 30 ? '≥30°C' : '<30°C'} in India) → AI adds{' '}
                                      <strong>+{rule.weatherAdd}</strong> for next day (
                                      {rule.estimatedTarget}).
                                    </span>
                                  ) : (
                                    <span>
                                      <strong className="text-[#631729]">Steady Rule:</strong>{' '}
                                      Prepared {rule.prepQty}, Sold <strong>{rule.soldQty}</strong> •
                                      Weather <strong>{rule.tempC}°C</strong> → AI keeps next-day
                                      demand balanced ({rule.estimatedTarget}).
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 pr-4 font-medium text-sage-600 transition-colors group-hover:text-olive-900">
                              {item.recent_avg}
                            </td>
                            <td className="py-3 pr-4">
                              <div className="font-semibold text-olive-800">
                                {item.central_quantity ?? item.predicted_quantity}
                              </div>
                              {item.lower_quantity != null && item.upper_quantity != null && (
                                <div className="text-[11px] text-sage-600">
                                  Range: {item.lower_quantity}–{item.upper_quantity}
                                </div>
                              )}
                            </td>
                            <td className="py-3 pr-4">
                              <span className="inline-flex items-center rounded-lg bg-saffron-100 px-2.5 py-1 text-xs font-bold text-olive-900 ring-1 ring-saffron-200 transition-all duration-150 group-hover:bg-saffron-200/80 group-hover:ring-saffron-400 group-hover:shadow-xs">
                                {rule.estimatedTarget}
                              </span>
                            </td>
                            <td className="py-3 pr-4">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => adjustApproved(key, -1)}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-sage-300 bg-sage-50 text-olive-800 transition-all duration-150 hover:border-[#631729] hover:bg-[#631729] hover:text-white active:scale-95"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  value={currentVal}
                                  onChange={(e) =>
                                    setEditedApproved((prev) => ({
                                      ...prev,
                                      [key]: e.target.value,
                                    }))
                                  }
                                  className="w-14 rounded-lg border border-sage-300 bg-white px-2 py-1 text-center text-sm font-bold text-olive-900 transition hover:border-saffron-400 focus:border-[#631729] focus:outline-none focus:ring-2 focus:ring-[#631729]/15"
                                />
                                <button
                                  type="button"
                                  onClick={() => adjustApproved(key, 1)}
                                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-sage-300 bg-sage-50 text-olive-800 transition-all duration-150 hover:border-[#631729] hover:bg-[#631729] hover:text-white active:scale-95"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                                {isEdited && (
                                  <span className="ml-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                                    Edited
                                  </span>
                                )}
                                {item.is_saved && !isEdited && (
                                  <span className="ml-1 rounded-md bg-olive-700 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                                    Saved
                                  </span>
                                )}
                              </div>
                            </td>
                          </motion.tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </div>
              </motion.div>
              }
            />

            {/* /timelines */}
            <Route
              path="/timelines"
              element={
                <motion.div
                  key="timelines"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={TAB_TRANSITION}
              className="space-y-5"
            >
              {/* Shop Opening & Closing Hours + Post-Close AI Report */}
              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-olive-900">
                      Shop Opening &amp; Closing Hours (Post-Close AI Analysis)
                    </h2>
                    <p className="text-xs text-sage-600">
                      Record morning opening &amp; night closing time. After closing, AI analyzes full-day waste &amp; shortages using the weather-aware +5 / +2 / +7 formula.
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      shopHours?.is_shop_closed
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-saffron-100 text-saffron-800'
                    }`}
                  >
                    {shopHours?.is_shop_closed
                      ? 'Shop Closed • Post-Close Report Ready'
                      : `Shop Open (${shopHours?.opening_time || '06:30'}–${shopHours?.closing_time || '23:00'})`}
                  </span>
                </div>

                <form
                  onSubmit={handleSaveShopHours}
                  className="mt-4 flex flex-wrap items-end gap-3 border-b border-sage-100 pb-4"
                >
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-olive-800">
                      Morning Opening Time
                    </label>
                    <input
                      type="time"
                      required
                      value={shopHours.opening_time || '06:30'}
                      onChange={(e) =>
                        setShopHours((prev) => ({ ...prev, opening_time: e.target.value }))
                      }
                      className="rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-1.5 text-sm font-semibold text-olive-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-olive-800">
                      Night Closing Time
                    </label>
                    <input
                      type="time"
                      required
                      value={shopHours.closing_time || '23:00'}
                      onChange={(e) =>
                        setShopHours((prev) => ({ ...prev, closing_time: e.target.value }))
                      }
                      className="rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-1.5 text-sm font-semibold text-olive-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-olive-800">
                      Auto-Buffer Start
                    </label>
                    <input
                      type="time"
                      required
                      value={shopHours.auto_buffer_start || '00:00'}
                      onChange={(e) =>
                        setShopHours((prev) => ({ ...prev, auto_buffer_start: e.target.value }))
                      }
                      className="rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-1.5 text-sm font-semibold text-olive-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-olive-800">
                      Auto-Buffer End
                    </label>
                    <input
                      type="time"
                      required
                      value={shopHours.auto_buffer_end || '04:00'}
                      onChange={(e) =>
                        setShopHours((prev) => ({ ...prev, auto_buffer_end: e.target.value }))
                      }
                      className="rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-1.5 text-sm font-semibold text-olive-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="cursor-pointer rounded-xl bg-olive-700 px-4 py-2 text-xs font-semibold text-white hover:bg-olive-800"
                  >
                    Save Shop Timings
                  </button>
                  <button
                    type="button"
                    onClick={() => loadShopAndPostClose(true)}
                    disabled={postCloseLoading}
                    className="cursor-pointer rounded-xl border border-saffron-300 bg-saffron-50 px-3.5 py-2 text-xs font-bold text-saffron-800 hover:bg-saffron-100 disabled:opacity-50"
                  >
                    {postCloseLoading ? 'Analyzing...' : 'Preview Post-Close AI Report'}
                  </button>
                </form>

                {postCloseReport && !postCloseReport.report_ready && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {postCloseReport.message}
                  </div>
                )}

                {postCloseReport?.report_ready && (
                  <div className="mt-4 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div className="rounded-xl border border-sage-200 bg-sage-50 p-3">
                        <div className="text-[11px] text-sage-600">Full-Day Prepared</div>
                        <div className="text-lg font-bold text-olive-900">
                          {postCloseReport.summary?.total_prepared}
                        </div>
                      </div>
                      <div className="rounded-xl border border-sage-200 bg-sage-50 p-3">
                        <div className="text-[11px] text-sage-600">Full-Day Sold</div>
                        <div className="text-lg font-bold text-olive-900">
                          {postCloseReport.summary?.total_sold}
                        </div>
                      </div>
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                        <div className="text-[11px] text-rose-800">Leftover / Waste</div>
                        <div className="text-lg font-bold text-rose-900">
                          {postCloseReport.summary?.total_waste}
                        </div>
                      </div>
                      <div className="rounded-xl border border-saffron-200 bg-saffron-50 p-3">
                        <div className="text-[11px] text-saffron-800">
                          Next-Day AI Estimate ({postCloseReport.temperature_c}°C)
                        </div>
                        <div className="text-lg font-bold text-olive-900">
                          {postCloseReport.summary?.next_day_total_estimate}
                        </div>
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto rounded-xl border border-sage-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-sage-50 text-[11px] uppercase text-sage-600">
                          <tr>
                            <th className="px-3 py-2">Dish</th>
                            <th className="px-3 py-2">Prep / Sold</th>
                            <th className="px-3 py-2">Post-Close Rule</th>
                            <th className="px-3 py-2 text-right">Next-Day Est.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sage-100">
                          {(postCloseReport.items || []).map((it) => (
                            <tr key={`${it.timeline}-${it.item_name}`}>
                              <td className="px-3 py-2 font-semibold text-olive-900">
                                {it.item_name}{' '}
                                <span className="text-[10px] font-normal text-sage-600">
                                  ({it.timeline})
                                </span>
                              </td>
                              <td className="px-3 py-2 text-sage-700">
                                {it.yesterday_prepared} / {it.yesterday_sold}
                              </td>
                              <td className="px-3 py-2 text-sage-700">{it.adjustment_rule}</td>
                              <td className="px-3 py-2 text-right font-bold text-[#631729]">
                                {it.auto_target_qty}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
                  <h2 className="text-base font-bold text-olive-900">
                    Previous Day ({previousDay?.date})
                  </h2>
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-sage-600" />
                    <select
                      value={previousDay?.date || ''}
                      onChange={async (e) => {
                        const prev = await api.getPreviousDay(e.target.value);
                        setPreviousDay(prev);
                      }}
                      className="rounded-xl border border-sage-300 bg-sage-50 px-3 py-1.5 text-sm text-olive-900"
                    >
                      {(previousDay?.available_dates || []).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {previousDay?.summary && (
                  <div className="mb-5 grid gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-sage-200 bg-sage-50 p-3.5">
                      <div className="text-xs text-sage-600">Sold</div>
                      <div className="text-xl font-bold text-olive-900">{previousDay.summary.total_actual}</div>
                    </div>
                    <div className="rounded-xl border border-sage-200 bg-sage-50 p-3.5">
                      <div className="text-xs text-sage-600">Prepared</div>
                      <div className="text-xl font-bold text-olive-900">{previousDay.summary.total_prepared}</div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                      <div className="text-xs font-medium text-amber-800">Surplus</div>
                      <div className="text-xl font-bold text-amber-900">{previousDay.summary.total_surplus}</div>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
                      <div className="text-xs font-medium text-rose-800">Shortage</div>
                      <div className="text-xl font-bold text-rose-900">{previousDay.summary.total_shortage}</div>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  {(previousDay?.timelines || []).map((slot) => {
                    const meta = TIMELINE_META[slot.timeline] || TIMELINE_META.Lunch;
                    const SlotIcon = meta.icon;
                    return (
                      <div
                        key={slot.timeline}
                        className={`rounded-2xl border p-4 ${meta.border} bg-sage-50/50`}
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <span className={`rounded-xl p-2 ${meta.badge}`}>
                              <SlotIcon className="h-4 w-4" />
                            </span>
                            <div>
                              <h3 className="font-bold text-olive-900">{slot.timeline}</h3>
                              <p className="text-xs text-sage-600">
                                {slot.start_time} – {slot.end_time}
                              </p>
                            </div>
                          </div>
                          <div className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-olive-900 ring-1 ring-sage-200">
                            {slot.total_actual} / {slot.total_prepared}
                          </div>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          {slot.items.map((it) => (
                            <div
                              key={it.item_name}
                              className="flex items-center justify-between rounded-xl bg-white px-3 py-2 ring-1 ring-sage-200/70"
                            >
                              <span className="font-semibold text-olive-900">{it.item_name}</span>
                              <span className="text-sage-700">
                                {it.actual_quantity} / {it.prepared_quantity}
                                {it.surplus > 0 && (
                                  <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900">
                                    +{it.surplus}
                                  </span>
                                )}
                                {it.shortage > 0 && (
                                  <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-900">
                                    -{it.shortage}
                                  </span>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-bold text-olive-900">Meal Timings</h2>
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    onClick={handleSaveTimelines}
                    className="rounded-xl bg-olive-700 px-4 py-2 text-sm font-semibold text-white hover:bg-olive-800"
                  >
                    Save Timings
                  </motion.button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {timelines.map((tl, idx) => (
                    <div key={tl.name} className="rounded-2xl border border-sage-200 bg-sage-50/70 p-4">
                      <div className="mb-2 font-bold text-olive-900">{tl.name}</div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <label className="text-sage-700">Start</label>
                          <input
                            type="time"
                            value={tl.start_time}
                            onChange={(e) => {
                              const copy = [...timelines];
                              copy[idx] = { ...copy[idx], start_time: e.target.value };
                              setTimelines(copy);
                            }}
                            className="mt-1 w-full rounded-lg border border-sage-300 bg-white px-2 py-1.5"
                          />
                        </div>
                        <div>
                          <label className="text-sage-700">End</label>
                          <input
                            type="time"
                            value={tl.end_time}
                            onChange={(e) => {
                              const copy = [...timelines];
                              copy[idx] = { ...copy[idx], end_time: e.target.value };
                              setTimelines(copy);
                            }}
                            className="mt-1 w-full rounded-lg border border-sage-300 bg-white px-2 py-1.5"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="text-sage-700">Kitchen Prep Capacity (portions)</label>
                          <input
                            type="number"
                            min="0"
                            value={tl.prep_capacity ?? ''}
                            placeholder="Optional cap"
                            onChange={(e) => {
                              const copy = [...timelines];
                              copy[idx] = {
                                ...copy[idx],
                                prep_capacity: e.target.value === '' ? null : Number(e.target.value),
                              };
                              setTimelines(copy);
                            }}
                            className="mt-1 w-full rounded-lg border border-sage-300 bg-white px-2 py-1.5"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                </div>
              </motion.div>
              }
            />

            {/* /upload */}
            <Route
              path="/upload"
              element={
                <motion.div
                  key="upload"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={TAB_TRANSITION}
              className="grid gap-5 lg:grid-cols-2"
            >
              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                <h2 className="mb-3 text-base font-bold text-olive-900">Upload CSV</h2>
                <form onSubmit={handleCsvUpload} className="space-y-4">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-sage-300 bg-sage-50 p-6 text-center transition hover:border-olive-600 hover:bg-olive-50/50">
                    <Upload className="mb-2 h-6 w-6 text-olive-600" />
                    <span className="text-sm font-semibold text-olive-900">
                      {selectedFile ? selectedFile.name : 'Choose a .csv file'}
                    </span>
                    <input
                      type="file"
                      accept=".csv"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCsvUploadMode('merge')}
                      className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        csvUploadMode === 'merge'
                          ? 'border-olive-700 bg-olive-700 text-white'
                          : 'border-sage-200 bg-sage-50 text-olive-900 hover:bg-sage-100'
                      }`}
                    >
                      Add / Merge Data
                    </button>
                    <button
                      type="button"
                      onClick={() => setCsvUploadMode('overwrite')}
                      className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        csvUploadMode === 'overwrite'
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-sage-200 bg-sage-50 text-olive-900 hover:bg-rose-50'
                      }`}
                    >
                      Overwrite Existing Data
                    </button>
                  </div>

                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={!selectedFile || uploading}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      selectedFile ? 'bg-olive-700 hover:bg-olive-800' : 'bg-sage-600'
                    }`}
                  >
                    <Upload className="h-4 w-4" />
                    {uploading ? 'Uploading...' : selectedFile ? `Upload "${selectedFile.name}"` : 'Select CSV'}
                  </motion.button>
                </form>

                <div className="mt-5 border-t border-sage-100 pt-4">
                  <div className="mb-2 text-xs font-semibold uppercase text-sage-600">Recent Uploads</div>
                  <ul className="space-y-1.5 text-xs text-sage-700">
                    {(dashboard?.upload_history || []).slice(0, 4).map((u) => (
                      <li
                        key={u.id}
                        className="flex items-center justify-between rounded-xl bg-sage-50 px-3 py-2"
                      >
                        <span className="font-medium text-olive-900">{u.filename}</span>
                        <span className="font-semibold text-olive-800">{u.rows_processed} rows</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                <h2 className="mb-3 text-base font-bold text-olive-900">Log Today&apos;s Sales</h2>
                <form onSubmit={handleRecordActual} className="space-y-3.5 text-sm">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-olive-800">Date</label>
                      <input
                        type="date"
                        required
                        value={actualForm.date}
                        onChange={(e) => setActualForm({ ...actualForm, date: e.target.value })}
                        className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-olive-800">Slot</label>
                      <select
                        value={actualForm.timeline}
                        onChange={(e) => setActualForm({ ...actualForm, timeline: e.target.value })}
                        className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                      >
                        {timelines.map((t) => (
                          <option key={t.name} value={t.name}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-olive-800">Dish</label>
                    <input
                      type="text"
                      required
                      list="known-dishes"
                      placeholder="Dish name"
                      value={actualForm.item_name}
                      onChange={(e) => setActualForm({ ...actualForm, item_name: e.target.value })}
                      className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                    />
                    <datalist id="known-dishes">
                      {knownItemNames.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-olive-800">Sold</label>
                      <input
                        type="number"
                        min="0"
                        required
                        placeholder="45"
                        value={actualForm.actual_quantity}
                        onChange={(e) =>
                          setActualForm({ ...actualForm, actual_quantity: e.target.value })
                        }
                        className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-olive-800">Prepared</label>
                      <input
                        type="number"
                        min="0"
                        placeholder="50"
                        value={actualForm.prepared_quantity}
                        onChange={(e) =>
                          setActualForm({ ...actualForm, prepared_quantity: e.target.value })
                        }
                        className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                      />
                    </div>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    className="w-full rounded-xl bg-olive-700 px-4 py-2.5 font-semibold text-white transition hover:bg-olive-800"
                  >
                    Save Entry
                  </motion.button>
                </form>
              </div>

              {/* Live Editable CSV / Sales Table */}
              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs lg:col-span-2">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-olive-900">
                      Edit Existing CSV / Sales Records
                    </h2>
                    <p className="text-xs text-sage-600">
                      Edit Sold or Prepared counts directly in the website and save without re-uploading CSV.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={salesDateFilter}
                      onChange={(e) => {
                        setSalesDateFilter(e.target.value);
                        loadRecentSales(e.target.value);
                      }}
                      className="rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-1.5 text-xs font-medium text-olive-900"
                    />
                    {salesDateFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setSalesDateFilter('');
                          loadRecentSales('');
                        }}
                        className="rounded-lg bg-sage-100 px-2.5 py-1.5 text-xs font-semibold text-olive-800 hover:bg-sage-200"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => loadRecentSales(salesDateFilter)}
                      className="rounded-xl border border-sage-300 bg-white px-3 py-1.5 text-xs font-semibold text-olive-800 hover:bg-sage-50"
                    >
                      {loadingSales ? 'Loading...' : 'Refresh'}
                    </button>
                  </div>
                </div>

                {recentSales.length === 0 ? (
                  <p className="py-6 text-center text-sm text-sage-600">
                    No sales records found for this filter.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-sage-200 text-xs font-semibold text-sage-600">
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Slot</th>
                          <th className="py-2 pr-3">Dish</th>
                          <th className="py-2 pr-3">Sold</th>
                          <th className="py-2 pr-3">Prepared</th>
                          <th className="py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-sage-100">
                        {recentSales.map((row) => {
                          const k = `${row.date}::${row.timeline}::${row.item_name}`;
                          const ed = salesEdits[k] || {
                            actual_quantity: row.actual_quantity,
                            prepared_quantity: row.prepared_quantity ?? '',
                          };
                          return (
                            <tr key={k} className="hover:bg-sage-50/40">
                              <td className="py-2 pr-3 text-xs font-medium text-sage-700 whitespace-nowrap">
                                {row.date}
                              </td>
                              <td className="py-2 pr-3 text-xs font-semibold text-olive-800">
                                {row.timeline}
                              </td>
                              <td className="py-2 pr-3 font-medium text-olive-900">
                                {row.item_name}
                              </td>
                              <td className="py-2 pr-3">
                                <input
                                  type="number"
                                  min="0"
                                  value={ed.actual_quantity}
                                  onChange={(e) =>
                                    setSalesEdits((prev) => ({
                                      ...prev,
                                      [k]: { ...ed, actual_quantity: e.target.value },
                                    }))
                                  }
                                  className="w-20 rounded-lg border border-sage-300 bg-white px-2 py-1 text-xs font-semibold text-olive-900"
                                />
                              </td>
                              <td className="py-2 pr-3">
                                <input
                                  type="number"
                                  min="0"
                                  value={ed.prepared_quantity}
                                  onChange={(e) =>
                                    setSalesEdits((prev) => ({
                                      ...prev,
                                      [k]: { ...ed, prepared_quantity: e.target.value },
                                    }))
                                  }
                                  className="w-20 rounded-lg border border-sage-300 bg-white px-2 py-1 text-xs font-semibold text-olive-900"
                                />
                              </td>
                              <td className="py-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveSalesRow(row)}
                                    className="rounded-lg bg-olive-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-olive-800"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSalesRow(row)}
                                    title="Delete row"
                                    className="rounded-lg border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </motion.div>
              }
            />

            {/* /performance */}
            <Route
              path="/performance"
              element={
                <motion.div
                  key="performance"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={TAB_TRANSITION}
              className="space-y-5"
            >
              {/* Sustainability & Cost Savings Impact Cards */}
              {dashboard?.impact && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-2xs">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                      <IndianRupee className="h-4 w-4" />
                      Estimated ₹ Saved (14d)
                    </div>
                    <div className="mt-1.5 text-2xl font-bold text-emerald-900">
                      ₹{Number(dashboard.impact.money_saved_inr || 0).toLocaleString('en-IN')}
                    </div>
                    <div className="mt-1 text-xs text-emerald-700">
                      ~{dashboard.impact.waste_prevented_portions} surplus portions avoided via AI
                    </div>
                  </div>
                  <div className="rounded-2xl border border-saffron-200 bg-saffron-50/70 p-5 shadow-2xs">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-saffron-800">
                      <Utensils className="h-4 w-4" />
                      Food Waste Prevented
                    </div>
                    <div className="mt-1.5 text-2xl font-bold text-saffron-900">
                      {dashboard.impact.food_saved_kg} kg
                    </div>
                    <div className="mt-1 text-xs text-saffron-700">
                      14d Surplus: {dashboard.impact.total_surplus_14d} • Shortage: {dashboard.impact.total_shortage_14d}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-olive-200 bg-olive-50/70 p-5 shadow-2xs">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-olive-800">
                      <Leaf className="h-4 w-4" />
                      CO₂ Emissions Prevented
                    </div>
                    <div className="mt-1.5 text-2xl font-bold text-olive-900">
                      {dashboard.impact.co2_prevented_kg} kg CO₂e
                    </div>
                    <div className="mt-1 text-xs text-olive-700">
                      Environmental footprint reduced by smarter prep
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs font-medium text-sage-600">7-Day Avg Error</div>
                  <div className="mt-1 text-2xl font-bold text-olive-900">
                    ±{(evalMetrics ?? dashboard?.evaluation)?.baseline_mae ?? '—'}{' '}
                    <span className="text-xs font-normal text-sage-600">plates</span>
                  </div>
                  <div className="mt-1 text-[11px] text-sage-600">
                    Error Rate: {(evalMetrics ?? dashboard?.evaluation)?.baseline_wape ?? '—'}% · Trend:{' '}
                    {(evalMetrics ?? dashboard?.evaluation)?.baseline_bias ?? '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs font-medium text-sage-600">AI Model Error</div>
                  <div className="mt-1 text-2xl font-bold text-olive-900">
                    ±{(evalMetrics ?? dashboard?.evaluation)?.rf_mae ?? 'N/A'}{' '}
                    <span className="text-xs font-normal text-sage-600">plates</span>
                  </div>
                  <div className="mt-1 text-[11px] text-sage-600">
                    Error Rate: {(evalMetrics ?? dashboard?.evaluation)?.rf_wape ?? '—'}% · Trend:{' '}
                    {(evalMetrics ?? dashboard?.evaluation)?.rf_bias ?? '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs font-medium text-sage-600">Stockout Frequency</div>
                  <div className="mt-1 text-2xl font-bold text-rose-800">
                    {(evalMetrics ?? dashboard?.evaluation)?.stockout_frequency_pct ?? 0}%
                  </div>
                  <div className="mt-1 text-[11px] text-sage-600">Historical censored slots</div>
                </div>
                <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                  <div className="text-xs font-medium text-sage-600">Backtest Window</div>
                  <div className="mt-1 text-2xl font-bold text-olive-900">
                    {(evalMetrics ?? dashboard?.evaluation)?.test_days ?? '—'} days
                  </div>
                  <div className="mt-1 text-[11px] text-sage-600">Chronological holdout</div>
                </div>
                <div className="rounded-2xl bg-olive-700 p-5 text-white shadow-sm">
                  <div className="text-xs font-medium text-olive-100">Active Model</div>
                  <div className="mt-1 text-xl font-bold uppercase">
                    {(evalMetrics ?? dashboard?.evaluation)?.selected_model === 'random_forest'
                      ? 'Random Forest'
                      : 'Baseline'}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-olive-900">
                    14-Day Graph (Sold vs Prepared)
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-xl bg-sage-100 p-0.5 text-xs font-semibold">
                      {[
                        { id: 'both', label: 'Both' },
                        { id: 'sold', label: 'Sold' },
                        { id: 'prepared', label: 'Prepared' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSeriesFilter(opt.id)}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            seriesFilter === opt.id
                              ? 'bg-olive-700 text-white'
                              : 'text-sage-700 hover:text-olive-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex rounded-xl bg-sage-100 p-0.5 text-xs font-semibold">
                      {[
                        { id: 'line', label: 'Line' },
                        { id: 'bar', label: 'Bar' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setChartType(opt.id)}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            chartType === opt.id
                              ? 'bg-saffron-500 text-white'
                              : 'text-sage-700 hover:text-olive-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <TrendChart
                  trend={dashboard?.trend}
                  chartType={chartType}
                  seriesFilter={seriesFilter}
                />
              </div>

              <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
                <h2 className="mb-3 text-base font-bold text-olive-900">Dish Accuracy</h2>
                {/* Mobile Cards (< md) */}
                <div className="space-y-2.5 md:hidden">
                  {(dashboard?.evaluation?.per_item || []).map((row) => (
                    <div
                      key={`${row.timeline}-${row.item_name}`}
                      className="rounded-xl border border-sage-200 bg-sage-50/40 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-olive-900">{row.item_name}</span>
                        <span className="text-sage-600">{row.timeline}</span>
                      </div>
                      <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                        <div className="rounded-lg bg-white p-1.5 ring-1 ring-sage-200">
                          <div className="text-[10px] text-sage-600">Base</div>
                          <div className="font-bold">±{row.baseline_mae}</div>
                        </div>
                        <div className="rounded-lg bg-white p-1.5 ring-1 ring-sage-200">
                          <div className="text-[10px] text-sage-600">RF</div>
                          <div className="font-bold text-olive-800">
                            {row.rf_mae != null ? `±${row.rf_mae}` : '—'}
                          </div>
                        </div>
                        <div className="rounded-lg bg-amber-50 p-1.5">
                          <div className="text-[10px] text-amber-800">Surplus</div>
                          <div className="font-bold text-amber-900">{row.avg_surplus}</div>
                        </div>
                        <div className="rounded-lg bg-rose-50 p-1.5">
                          <div className="text-[10px] text-rose-800">Short</div>
                          <div className="font-bold text-rose-900">{row.avg_shortage}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-sage-200 text-xs uppercase text-sage-600">
                        <th className="py-2.5 pr-4">Slot</th>
                        <th className="py-2.5 pr-4">Dish</th>
                        <th className="py-2.5 pr-4">Baseline</th>
                        <th className="py-2.5 pr-4">RF</th>
                        <th className="py-2.5 pr-4">Surplus</th>
                        <th className="py-2.5 pr-4">Shortage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sage-100">
                      {(dashboard?.evaluation?.per_item || []).map((row) => (
                        <tr key={`${row.timeline}-${row.item_name}`} className="hover:bg-sage-50/70">
                          <td className="py-2.5 pr-4 text-sage-700">{row.timeline}</td>
                          <td className="py-2.5 pr-4 font-semibold text-olive-900">
                            {row.item_name}
                          </td>
                          <td className="py-2.5 pr-4">±{row.baseline_mae}</td>
                          <td className="py-2.5 pr-4 font-bold text-olive-800">
                            {row.rf_mae != null ? `±${row.rf_mae}` : '—'}
                          </td>
                          <td className="py-2.5 pr-4">
                            <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                              {row.avg_surplus}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4">
                            <span className="rounded bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-900">
                              {row.avg_shortage}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
              }
            />
            <Route
              path="/handover"
              element={
                <motion.div
                  key="handover"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={TAB_TRANSITION}
                >
                  <HandoverSection
                    activeRole={activeRole}
                    onRoleChange={handleRoleChange}
                    targetDate={targetDate}
                    forecastItems={forecast?.items || []}
                    prevDay={previousDay}
                    onShareText={handleSharePlan}
                    onToast={(msg, type) => {
                      if (type === 'error') setErrorMsg(msg);
                      else setStatusMsg(msg);
                    }}
                  />
                </motion.div>
              }
            />
            <Route
              path="/profile"
              element={
                <motion.div
                  key="profile"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={TAB_TRANSITION}
                >
                  <ProfileSection
                    profile={profile}
                    onUpdateProfile={handleOnboardingComplete}
                    onSignOut={handleSignOut}
                  />
                </motion.div>
              }
            />
            <Route
              path="/intelligence"
              element={
                <motion.div
                  key="intelligence"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={TAB_TRANSITION}
                >
                  <IntelligenceSection
                    branchId={activeBranchId}
                    targetDate={targetDate}
                    city={city}
                    forecast={forecast}
                  />
                </motion.div>
              }
            />
            <Route
              path="/inventory"
              element={
                <motion.div
                  key="inventory"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={TAB_TRANSITION}
                >
                  <InventoryWastageSection
                    branchId={activeBranchId}
                    targetDate={targetDate}
                    city={city}
                  />
                </motion.div>
              }
            />
            <Route
              path="/branches"
              element={
                <motion.div
                  key="branches"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={TAB_TRANSITION}
                >
                  <BranchesCombosSection
                    branches={branches}
                    activeBranchId={activeBranchId}
                    onSelectBranch={handleSelectBranch}
                    onBranchesUpdated={loadBranches}
                  />
                </motion.div>
              }
            />
            <Route
              path="/settings"
              element={
                <motion.div
                  key="settings"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={TAB_TRANSITION}
                >
                  <SettingsSection
                    settings={settings}
                    timelines={timelines}
                    onSaveSettings={handleSaveSettings}
                    onToggleTimeline={handleToggleTimeline}
                    onResetDefaults={handleResetSettings}
                    onDataReset={handleResetSampleData}
                  />
                </motion.div>
              }
            />
            <Route path="*" element={<Navigate to="/plan" replace />} />
          </Routes>
        </AnimatePresence>
      </main>

      {/* Grocery List Modal */}
      <AnimatePresence>
        {showGroceryModal && groceryData && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowGroceryModal(false)}
              className="fixed inset-0 bg-olive-900/50 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-sage-200 bg-[#fffdf9] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-sage-200 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-saffron-100 text-saffron-700">
                    <ShoppingBasket className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-olive-900">
                        Raw Material / Grocery List
                      </h3>
                      {groceryData.is_saved && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Saved
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-sage-600">
                      {groceryData.target_date} • Edit quantities &amp; save (persists until edited)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGroceryModal(false)}
                  className="rounded-lg p-1.5 text-sage-600 hover:bg-sage-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="overflow-y-auto p-5">
                <div className="divide-y divide-sage-100 rounded-xl border border-sage-200 bg-white">
                  {(groceryData.ingredients || []).map((ing, idx) => (
                    <div
                      key={`${ing.category}-${ing.name}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                    >
                      <div>
                        <div className="font-semibold text-olive-900">{ing.name}</div>
                        <div className="text-xs text-sage-600">{ing.category}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={ing.quantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGroceryData((prev) => ({
                              ...prev,
                              ingredients: prev.ingredients.map((row, rIdx) =>
                                rIdx === idx ? { ...row, quantity: val } : row
                              ),
                            }));
                          }}
                          className="w-20 rounded-lg border border-sage-300 bg-sage-50/40 px-2 py-1 text-right text-xs font-bold text-olive-900 focus:border-olive-700 focus:outline-none"
                        />
                        <span className="min-w-[34px] rounded-lg bg-saffron-100 px-2 py-1 text-center text-xs font-bold text-saffron-800">
                          {ing.unit}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sage-200 bg-sage-50/60 px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => handleGenerateGroceryList(true)}
                  disabled={groceryLoading}
                  className="cursor-pointer rounded-xl border border-sage-300 bg-white px-3 py-2 text-xs font-semibold text-sage-700 hover:bg-sage-100 disabled:opacity-50"
                >
                  Recalculate from Prep
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveGroceryList}
                    disabled={groceryLoading}
                    className="cursor-pointer rounded-xl bg-[#631729] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e1120] disabled:opacity-50"
                  >
                    {groceryLoading ? 'Saving...' : 'Save List'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyGroceryList}
                    className="cursor-pointer rounded-xl bg-olive-700 px-4 py-2 text-xs font-semibold text-white hover:bg-olive-800"
                  >
                    Copy Bazaar List
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CSV Upload Confirmation & Progress Modal */}
      <AnimatePresence>
        {uploadModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-olive-900/40 p-4 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="w-full max-w-md rounded-2xl border border-sage-200 bg-[#fffdf9] p-6 shadow-xl"
            >
              {uploadModal.stage === 'confirm' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-saffron-100 text-saffron-700">
                      <Upload className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-olive-900">Confirm CSV Upload</h3>
                      <p className="text-xs text-sage-600">Review before merging into sales history</p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-sage-200 bg-sage-50 p-3.5 text-sm">
                    <div className="font-semibold text-olive-900">{uploadModal.file.name}</div>
                    <div className="mt-0.5 text-xs text-sage-600">
                      Size: {(uploadModal.file.size / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setUploadModal(null)}
                      className="rounded-xl border border-sage-300 bg-white px-4 py-2 text-sm font-semibold text-olive-900 hover:bg-sage-50"
                    >
                      Cancel
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={confirmCsvUpload}
                      className="rounded-xl bg-olive-700 px-4 py-2 text-sm font-semibold text-white hover:bg-olive-800"
                    >
                      Confirm Upload
                    </motion.button>
                  </div>
                </div>
              )}

              {uploadModal.stage === 'uploading' && (
                <div className="flex flex-col items-center py-6 text-center">
                  <Loader2 className="mb-3 h-9 w-9 animate-spin text-olive-700" />
                  <h3 className="text-base font-bold text-olive-900">Uploading CSV...</h3>
                  <p className="mt-1 text-xs text-sage-600">
                    Validating and merging {uploadModal.file?.name}
                  </p>
                </div>
              )}

              {uploadModal.stage === 'success' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-saffron-100 text-saffron-700">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-olive-900">Upload Confirmed</h3>
                      <p className="text-xs text-sage-600">{uploadModal.data?.filename}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-sage-200 bg-sage-50 p-3.5 text-xs">
                    <div>
                      <div className="text-sage-600">Rows Processed</div>
                      <div className="mt-0.5 text-base font-bold text-olive-900">
                        {uploadModal.data?.rows_processed}
                      </div>
                    </div>
                    <div>
                      <div className="text-sage-600">Date Range</div>
                      <div className="mt-0.5 font-semibold text-olive-900">
                        {uploadModal.data?.date_range?.start} → {uploadModal.data?.date_range?.end}
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setUploadModal(null)}
                      className="rounded-xl border border-sage-300 bg-white px-4 py-2 text-sm font-semibold text-olive-900 hover:bg-sage-50"
                    >
                      Done
                    </button>
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => {
                        setUploadModal(null);
                        navigate('/plan');
                      }}
                      className="rounded-xl bg-olive-700 px-4 py-2 text-sm font-semibold text-white hover:bg-olive-800"
                    >
                      View Forecast
                    </motion.button>
                  </div>
                </div>
              )}

              {uploadModal.stage === 'error' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-olive-900">Upload Failed</h3>
                      <p className="text-xs text-rose-700">{uploadModal.error}</p>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setUploadModal(null)}
                      className="rounded-xl bg-olive-700 px-4 py-2 text-sm font-semibold text-white hover:bg-olive-800"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <CopilotPanel
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        branchId={activeBranchId}
        targetDate={targetDate}
        city={city}
        onPlanApproved={() => runForecast(targetDate, safetyBufferPct, isHoliday, modelMode)}
      />
    </div>
  );
}
