import { useEffect, useState } from 'react';
import { api } from '../api';

export function HandoverSection({
  activeRole,
  onRoleChange,
  targetDate,
  forecastItems,
  prevDay,
  onShareText,
  onToast,
}) {
  const [handovers, setHandovers] = useState([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const toRole = activeRole === 'Manager' ? 'Owner' : 'Manager';

  async function loadHandovers() {
    try {
      setLoading(true);
      const data = await api.getHandovers(20);
      setHandovers(data.handovers || []);
    } catch (err) {
      onToast?.(err.message || 'Could not load handover notes', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHandovers();
  }, []);

  const totalApproved = forecastItems.reduce(
    (sum, item) => sum + Number(item.approved_quantity ?? item.recommended_quantity ?? 0),
    0
  );
  const prevSurplus = prevDay?.summary?.total_surplus ?? 0;
  const prevShortage = prevDay?.summary?.total_shortage ?? 0;

  const autoSummary = `Date: ${targetDate} | Planned Prep: ${totalApproved} portions (${forecastItems.length} dishes) | Last Day Surplus: ${prevSurplus}, Shortage: ${prevShortage}`;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!note.trim()) return;
    try {
      setSaving(true);
      const res = await api.createHandover({
        target_date: targetDate,
        from_role: activeRole,
        to_role: toRole,
        note: note.trim(),
        summary_text: autoSummary,
      });
      setHandovers((prev) => [res.handover, ...prev]);
      setNote('');
      onToast?.(`Handover sent from ${activeRole} to ${toRole}`);
    } catch (err) {
      onToast?.(err.message || 'Failed to save handover note', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Role & Handover Header */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-warm)] rounded-2xl p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              <span>Role Handover</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200">
                {activeRole} View
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] mt-1">
              {activeRole} → {toRole} Daily Handover
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Pass today&apos;s prep numbers, kitchen notes, and surplus/shortage highlights cleanly between Manager and Owner.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-[var(--bg-subtle)] p-1 rounded-xl border border-[var(--border-warm)] self-start">
            {['Manager', 'Owner'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onRoleChange(r)}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                  activeRole === r
                    ? 'bg-[#631729] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {/* Live Snapshot Summary */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-warm)] p-3.5">
            <div className="text-xs text-[var(--text-muted)] font-medium">Target Prep Date</div>
            <div className="text-lg font-bold text-[var(--text-primary)] mt-0.5">{targetDate}</div>
          </div>
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-warm)] p-3.5">
            <div className="text-xs text-[var(--text-muted)] font-medium">Planned Total</div>
            <div className="text-lg font-bold text-[#631729] dark:text-amber-400 mt-0.5">
              {totalApproved} portions
            </div>
          </div>
          <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-warm)] p-3.5">
            <div className="text-xs text-[var(--text-muted)] font-medium">Previous Day Balance</div>
            <div className="text-sm font-semibold text-[var(--text-primary)] mt-1">
              Surplus {prevSurplus} · Shortage {prevShortage}
            </div>
          </div>
        </div>

        {/* New Handover Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-[var(--text-primary)]">
              Handover Note ({activeRole} → {toRole})
            </label>
            <button
              type="button"
              onClick={() => onShareText?.(`${autoSummary}\nNote (${activeRole}): ${note || 'Ready for shift.'}`)}
              className="text-xs font-semibold text-[#631729] dark:text-amber-400 hover:underline cursor-pointer"
            >
              Share / Copy Summary
            </button>
          </div>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              activeRole === 'Manager'
                ? 'e.g., Paneer stock low for Dinner, approved +10% buffer for rainy evening snack...'
                : 'e.g., Approved extra chai & pakora prep for tomorrow, keep oil waste under 5%...'
            }
            className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#631729]/40"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)]">
              Auto-attaches: {autoSummary}
            </span>
            <button
              type="submit"
              disabled={saving || !note.trim()}
              className="px-4 py-2 rounded-xl bg-[#631729] hover:bg-[#4e1120] disabled:opacity-50 text-white text-sm font-semibold transition-all cursor-pointer"
            >
              {saving ? 'Sending...' : `Send to ${toRole}`}
            </button>
          </div>
        </form>
      </div>

      {/* Handover Log */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-warm)] rounded-2xl p-5 sm:p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-[var(--text-primary)]">Recent Handover Log</h3>
          <button
            type="button"
            onClick={loadHandovers}
            className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--text-muted)]">Loading handover history...</p>
        ) : handovers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-warm)] p-6 text-center text-sm text-[var(--text-muted)]">
            No handovers logged yet. Send your first Manager ↔ Owner note above!
          </div>
        ) : (
          <div className="space-y-3">
            {handovers.map((h) => (
              <div
                key={h.id}
                className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-subtle)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#631729] text-white">
                      {h.from_role} → {h.to_role}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      For {h.target_date}
                    </span>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">{h.created_at}</span>
                </div>
                <p className="text-sm text-[var(--text-primary)] mt-2 whitespace-pre-line">
                  {h.note}
                </p>
                {h.summary_text && (
                  <p className="text-xs text-[var(--text-muted)] mt-2 pt-2 border-t border-[var(--border-warm)]">
                    {h.summary_text}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
