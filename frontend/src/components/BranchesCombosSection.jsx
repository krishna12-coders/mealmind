import { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
} from 'lucide-react';
import { api } from '../api';

export default function BranchesCombosSection({
  branches = [],
  activeBranchId = 1,
  onSelectBranch,
  onBranchesUpdated,
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [multiBranch, setMultiBranch] = useState(null);
  const [combos, setCombos] = useState([]);
  const [menuOptimizer, setMenuOptimizer] = useState(null);
  const [menuItems, setMenuItems] = useState([]);
  const [savingBranch, setSavingBranch] = useState(false);
  const [branchMsg, setBranchMsg] = useState(null);

  const [branchForm, setBranchForm] = useState({
    name: '',
    code: '',
    city: 'Mumbai',
    address: '',
  });

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [mbRes, comboRes, optRes, menuRes] = await Promise.all([
        api.getMultiBranchAnalytics(),
        api.getCombos({ branchId: activeBranchId }),
        api.getMenuOptimizer(activeBranchId),
        api.getMenuItems(activeBranchId),
      ]);
      setMultiBranch(mbRes);
      setCombos(comboRes.combos || []);
      setMenuOptimizer(optRes);
      setMenuItems(menuRes.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [activeBranchId]);

  async function handleCreateBranch(e) {
    e.preventDefault();
    if (!branchForm.name.trim()) return;
    setSavingBranch(true);
    setBranchMsg(null);
    try {
      const res = await api.saveBranch({
        name: branchForm.name.trim(),
        code: branchForm.code.trim() || undefined,
        city: branchForm.city.trim() || 'Mumbai',
        address: branchForm.address.trim(),
        timezone: 'Asia/Kolkata',
        active: 1,
      });
      setBranchForm({ name: '', code: '', city: 'Mumbai', address: '' });
      setBranchMsg(`Branch "${res.branch?.name || branchForm.name}" saved.`);
      if (onBranchesUpdated) await onBranchesUpdated();
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingBranch(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-sage-200 bg-white p-10 text-sm text-sage-700">
        <Loader2 className="h-5 w-5 animate-spin text-olive-700" />
        Loading Multi-Branch, Combo & Menu Pricing Intelligence...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-olive-900">
            Multi-Branch, Combos & Menu Pricing Insights
          </h2>
          <p className="text-xs text-sage-600">
            Manage restaurant branches, discover high-correlation meal combos, and optimize menu pricing.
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

      {/* Branches Switcher & Creator */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-olive-700" />
              <h3 className="text-base font-bold text-olive-900">
                Branches ({branches.length || multiBranch?.branch_count || 1})
              </h3>
            </div>
            {branchMsg && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-olive-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {branchMsg}
              </span>
            )}
          </div>

          <div className="space-y-2">
            {(branches.length ? branches : multiBranch?.branches || []).map((b) => {
              const id = b.id ?? b.branch_id;
              const isSelected = Number(id) === Number(activeBranchId);
              return (
                <div
                  key={id || b.name}
                  className={`flex items-center justify-between rounded-xl border p-3 text-xs ${
                    isSelected
                      ? 'border-olive-600 bg-olive-50/70'
                      : 'border-sage-200 bg-sage-50/40'
                  }`}
                >
                  <div>
                    <div className="font-bold text-olive-900">
                      {b.name}{' '}
                      {b.code && (
                        <span className="ml-1 rounded bg-sage-200 px-1.5 py-0.5 text-[10px] text-sage-700">
                          {b.code}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-sage-600">
                      {b.city || 'Mumbai'} {b.address ? `• ${b.address}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectBranch?.(id)}
                    className={`rounded-lg px-3 py-1.5 font-bold transition ${
                      isSelected
                        ? 'bg-olive-700 text-white'
                        : 'border border-sage-300 bg-white text-olive-900 hover:bg-sage-100'
                    }`}
                  >
                    {isSelected ? 'Active' : 'Switch'}
                  </button>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleCreateBranch} className="mt-4 border-t border-sage-200 pt-4">
            <div className="mb-2 text-xs font-bold text-olive-900">Add New Branch</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Branch name"
                value={branchForm.name}
                onChange={(e) => setBranchForm((p) => ({ ...p, name: e.target.value }))}
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
                required
              />
              <input
                type="text"
                placeholder="Code (e.g. MUM-02)"
                value={branchForm.code}
                onChange={(e) => setBranchForm((p) => ({ ...p, code: e.target.value }))}
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="City"
                value={branchForm.city}
                onChange={(e) => setBranchForm((p) => ({ ...p, city: e.target.value }))}
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={savingBranch}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-olive-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-olive-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingBranch ? 'Saving...' : 'Add Branch'}
              </button>
            </div>
          </form>
        </div>

        {/* Combo Demand Intelligence */}
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-saffron-600" />
              <h3 className="text-base font-bold text-olive-900">Combo Demand Intelligence</h3>
            </div>
            <span className="rounded-full bg-saffron-100 px-2.5 py-0.5 text-xs font-bold text-saffron-800">
              {combos.length} pairs
            </span>
          </div>
          {!combos.length ? (
            <p className="text-xs text-sage-600">
              No strong co-occurring dish pairs found above correlation threshold.
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {combos.slice(0, 8).map((c, idx) => (
                <div
                  key={`${c.item_a}-${c.item_b}-${idx}`}
                  className="rounded-xl border border-sage-200 bg-sage-50/40 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-olive-900">
                      {c.item_a} + {c.item_b}
                    </span>
                    <span
                      title="Pearson correlation between daily sales of both dishes (-1 to +1)"
                      className="rounded-md bg-olive-100 px-2 py-0.5 font-bold text-olive-800"
                    >
                      Pair Correlation r = {Number(c.demand_correlation ?? c.correlation ?? 0).toFixed(2)}
                    </span>
                  </div>
                  {c.recommendation && (
                    <div className="mt-1 text-[11px] text-sage-600">{c.recommendation}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Menu Engineering & Pricing Optimizer */}
      {menuOptimizer && (
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-saffron-600" />
              <h3 className="text-base font-bold text-olive-900">
                Menu & Pricing Optimizer (BCG Matrix)
              </h3>
            </div>
            {menuOptimizer.summary && (
              <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                <span className="rounded-full bg-olive-100 px-2.5 py-0.5 text-olive-800">
                  Stars: {menuOptimizer.summary.Star ?? 0}
                </span>
                <span className="rounded-full bg-saffron-100 px-2.5 py-0.5 text-saffron-800">
                  Plowhorses: {menuOptimizer.summary.Plowhorse ?? 0}
                </span>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
                  Puzzles: {menuOptimizer.summary.Puzzle ?? 0}
                </span>
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                  Dogs: {menuOptimizer.summary.Dog ?? 0}
                </span>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-sage-200 uppercase text-sage-600">
                  <th className="py-2 pr-3">Dish</th>
                  <th className="py-2 pr-3">Quadrant</th>
                  <th className="py-2 pr-3">Price / Margin</th>
                  <th className="py-2 pr-3">Avg Qty</th>
                  <th className="py-2 pr-3">Pricing / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-100">
                {(menuOptimizer.items || []).slice(0, 12).map((item, idx) => (
                  <tr key={`${item.item_name}-${idx}`} className="hover:bg-sage-50/70">
                    <td className="py-2 pr-3 font-semibold text-olive-900">{item.item_name}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.quadrant === 'Star'
                            ? 'bg-olive-100 text-olive-800'
                            : item.quadrant === 'Plowhorse'
                              ? 'bg-saffron-100 text-saffron-800'
                              : item.quadrant === 'Puzzle'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {item.quadrant}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-sage-700">
                      ₹{item.price ?? '—'} ({item.margin_pct != null ? `${item.margin_pct}%` : '—'})
                    </td>
                    <td className="py-2 pr-3 font-medium text-olive-900">
                      {item.avg_daily_qty ?? item.total_qty ?? '—'}
                    </td>
                    <td className="py-2 pr-3 text-sage-700">
                      {item.recommendation || item.pricing_suggestion || 'Maintain'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Branch Menu Items */}
      {menuItems.length > 0 && (
        <div className="rounded-2xl border border-sage-200 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <Tag className="h-4 w-4 text-olive-700" />
            <h3 className="text-base font-bold text-olive-900">
              Branch Menu Catalog ({menuItems.length} items)
            </h3>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {menuItems.map((m) => (
              <div
                key={m.item_name}
                className="rounded-xl border border-sage-200 bg-sage-50/40 p-2.5 text-xs"
              >
                <div className="font-bold text-olive-900">{m.item_name}</div>
                <div className="mt-0.5 text-[11px] text-sage-600">
                  {m.meal_period} • ₹{m.price} • Cap: {m.prep_capacity}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
