import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  IndianRupee,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Zap,
} from 'lucide-react';
import { api } from '../api';

export default function InventoryWastageSection({ branchId = 1, targetDate, city }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [alertsData, setAlertsData] = useState(null);
  const [stockItems, setStockItems] = useState([]);
  const [wastage, setWastage] = useState(null);
  const [anomalies, setAnomalies] = useState(null);
  const [savingStock, setSavingStock] = useState(false);
  const [stockMsg, setStockMsg] = useState(null);

  const [newIngredient, setNewIngredient] = useState({
    ingredient_name: '',
    unit: 'kg',
    current_stock: '',
    reorder_level: '',
    max_capacity: '',
    cost_per_unit: '',
    shelf_life_days: '3',
  });

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [alertsRes, stockRes, wasteRes, anomRes] = await Promise.all([
        api.getInventoryAlerts({ targetDate, branchId, city }),
        api.getInventoryStock(branchId),
        api.getWastageAnalytics({ targetDate, branchId, city }),
        api.getAnomalies({ branchId }),
      ]);
      setAlertsData(alertsRes);
      setStockItems(stockRes.stock || []);
      setWastage(wasteRes);
      setAnomalies(anomRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [branchId, targetDate, city]);

  async function handleAddIngredient(e) {
    e.preventDefault();
    if (!newIngredient.ingredient_name.trim()) return;
    setSavingStock(true);
    setStockMsg(null);
    try {
      await api.saveInventoryStock(branchId, [
        {
          ingredient_name: newIngredient.ingredient_name.trim(),
          unit: newIngredient.unit || 'kg',
          current_stock: Number(newIngredient.current_stock || 0),
          reorder_level: Number(newIngredient.reorder_level || 5),
          max_capacity: Number(newIngredient.max_capacity || 50),
          cost_per_unit: Number(newIngredient.cost_per_unit || 0),
          shelf_life_days: Number(newIngredient.shelf_life_days || 3),
        },
      ]);
      setNewIngredient({
        ingredient_name: '',
        unit: 'kg',
        current_stock: '',
        reorder_level: '',
        max_capacity: '',
        cost_per_unit: '',
        shelf_life_days: '3',
      });
      setStockMsg('Ingredient stock updated.');
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingStock(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-sage-200 bg-white p-10 text-sm text-sage-700">
        <Loader2 className="h-5 w-5 animate-spin text-olive-700" />
        Loading Inventory Alerts, Wastage & Anomaly Analytics...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-olive-900">
            Inventory Alerts, Wastage & Anomaly Analytics
          </h2>
          <p className="text-xs text-sage-600">
            Ingredient shortage alerts, recipe requirements, leftover wastage cost & demand anomalies.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sage-300 bg-white px-3.5 py-2 text-xs font-bold text-olive-900 hover:bg-sage-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {/* Wastage KPI Cards */}
      {wastage && (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-sage-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-medium text-sage-600">Total Waste Units</div>
            <div className="mt-1 text-2xl font-bold text-olive-900">
              {wastage.total_waste_units ?? 0}
            </div>
          </div>
          <div className="rounded-2xl border border-sage-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-medium text-sage-600">Avg Daily Waste</div>
            <div className="mt-1 text-2xl font-bold text-olive-900">
              {wastage.avg_daily_waste_units ?? 0}
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-2xs">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Overall Waste Rate
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-900">
              {wastage.overall_waste_rate_pct ?? 0}%
            </div>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4 shadow-2xs">
            <div className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-rose-800">
              <IndianRupee className="h-3.5 w-3.5" />
              Est. Waste Cost
            </div>
            <div className="mt-1 text-2xl font-bold text-rose-900">
              ₹{Number(wastage.estimated_total_waste_cost ?? 0).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Ingredient Alerts & Stock */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-saffron-600" />
              <h3 className="text-base font-bold text-olive-900">Smart Inventory Alerts</h3>
            </div>
            <div className="flex gap-1.5 text-[11px] font-bold">
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                Critical: {alertsData?.critical_shortage_count ?? 0}
              </span>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                Reorder: {alertsData?.reorder_soon_count ?? 0}
              </span>
            </div>
          </div>

          {!alertsData?.alerts?.length ? (
            <div className="rounded-xl border border-dashed border-sage-300 bg-sage-50/50 p-4 text-xs text-sage-600">
              {alertsData?.has_stock_data
                ? 'All tracked ingredients are above reorder levels for the current forecast.'
                : 'Add ingredient stock & recipes below to enable automated shortage alerts.'}
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {alertsData.alerts.map((al, idx) => (
                <div
                  key={`${al.ingredient_name}-${idx}`}
                  className="flex items-center justify-between rounded-xl border border-sage-200 bg-sage-50/40 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-olive-900">{al.ingredient_name}</div>
                    <div className="text-[11px] text-sage-600">
                      Stock: {al.current_stock} {al.unit} • Needed: {al.required_qty ?? al.needed_qty ?? 0}{' '}
                      {al.unit}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                      al.severity === 'critical' || al.status === 'critical'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {al.severity || al.status || 'alert'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Add / Update Ingredient Form */}
          <form onSubmit={handleAddIngredient} className="mt-4 border-t border-sage-200 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-olive-900">Add / Update Ingredient Stock</span>
              {stockMsg && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-olive-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {stockMsg}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input
                type="text"
                placeholder="Ingredient"
                value={newIngredient.ingredient_name}
                onChange={(e) =>
                  setNewIngredient((p) => ({ ...p, ingredient_name: e.target.value }))
                }
                className="col-span-2 rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
                required
              />
              <input
                type="number"
                step="0.1"
                placeholder="Stock"
                value={newIngredient.current_stock}
                onChange={(e) =>
                  setNewIngredient((p) => ({ ...p, current_stock: e.target.value }))
                }
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
                required
              />
              <input
                type="text"
                placeholder="Unit (kg/L)"
                value={newIngredient.unit}
                onChange={(e) => setNewIngredient((p) => ({ ...p, unit: e.target.value }))}
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                step="0.1"
                placeholder="Reorder lvl"
                value={newIngredient.reorder_level}
                onChange={(e) =>
                  setNewIngredient((p) => ({ ...p, reorder_level: e.target.value }))
                }
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                step="0.1"
                placeholder="Cost/unit ₹"
                value={newIngredient.cost_per_unit}
                onChange={(e) =>
                  setNewIngredient((p) => ({ ...p, cost_per_unit: e.target.value }))
                }
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={savingStock}
                className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-olive-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-olive-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingStock ? 'Saving...' : 'Save Stock'}
              </button>
            </div>
          </form>
        </div>

        {/* High Waste Items & Current Stock */}
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-rose-600" />
            <h3 className="text-base font-bold text-olive-900">High Wastage Dishes</h3>
          </div>
          {!(wastage?.high_waste_items || wastage?.items || []).length ? (
            <p className="text-xs text-sage-600">No wastage data recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(wastage.high_waste_items?.length ? wastage.high_waste_items : wastage.items)
                .slice(0, 8)
                .map((w, idx) => (
                  <div
                    key={`${w.item_name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-sage-200 bg-sage-50/40 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-olive-900">{w.item_name}</div>
                      <div className="text-[11px] text-sage-600">
                        {w.timeline || 'All'} • Avg waste: {w.avg_waste_units ?? w.total_waste_units ?? 0}{' '}
                        units
                      </div>
                    </div>
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                      {w.waste_rate_pct ?? 0}% waste
                    </span>
                  </div>
                ))}
            </div>
          )}

          {stockItems.length > 0 && (
            <div className="mt-4 border-t border-sage-200 pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-olive-900">
                <Package className="h-3.5 w-3.5 text-olive-700" />
                Tracked Ingredients ({stockItems.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {stockItems.slice(0, 12).map((s) => (
                  <span
                    key={s.ingredient_name}
                    className="rounded-lg border border-sage-200 bg-sage-50 px-2.5 py-1 text-[11px] font-semibold text-olive-900"
                  >
                    {s.ingredient_name}: {s.current_stock} {s.unit}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Anomaly Detection */}
      {anomalies && (
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-saffron-600" />
              <h3 className="text-base font-bold text-olive-900">
                AI Demand Anomaly Detection
              </h3>
            </div>
            <span className="rounded-full bg-saffron-100 px-3 py-1 text-xs font-bold text-saffron-800">
              {anomalies.anomaly_count ?? 0} anomalies detected
            </span>
          </div>
          {!(anomalies.anomalies || []).length ? (
            <p className="text-xs text-sage-600">No statistical demand anomalies detected.</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {anomalies.anomalies.slice(0, 9).map((a, idx) => (
                <div
                  key={`${a.date}-${a.item_name}-${idx}`}
                  className="rounded-xl border border-sage-200 bg-sage-50/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-olive-900">{a.item_name}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        a.direction === 'spike' || (a.z_score ?? 0) > 0
                          ? 'bg-saffron-100 text-saffron-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      z = {Number(a.z_score ?? 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-sage-600">
                    {a.date} · {a.timeline} · Actual: {a.actual_quantity} (Expected ~
                    {a.expected_quantity ?? a.mean_quantity ?? '—'})
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
