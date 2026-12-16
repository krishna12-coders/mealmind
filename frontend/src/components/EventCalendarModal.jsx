import { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

const EVENT_OPTIONS = [
  { id: 'Normal Day', label: 'Normal Day', badge: 'bg-sage-100 text-sage-700', dot: '' },
  { id: 'Exam Week', label: 'Exam Week (-25%)', badge: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  { id: 'College Fest', label: 'College Fest (+35%)', badge: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  { id: 'Hostel Vacation', label: 'Hostel Vacation (-50%)', badge: 'bg-rose-100 text-rose-800', dot: 'bg-rose-500' },
  { id: 'Special Menu', label: 'Special Menu (+20%)', badge: 'bg-purple-100 text-purple-800', dot: 'bg-purple-500' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function EventCalendarModal({
  open,
  onClose,
  selectedDate,
  dateEvents,
  onSelectDateAndEvent,
  onSaveDateEvent,
}) {
  const initialDate = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [draftDate, setDraftDate] = useState(selectedDate || new Date().toISOString().slice(0, 10));

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDay; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const iso = `${viewYear}-${mm}-${dd}`;
      const dow = new Date(viewYear, viewMonth, d).getDay();
      cells.push({ day: d, iso, isWeekend: dow === 0 || dow === 6 });
    }
    return cells;
  }, [viewYear, viewMonth]);

  if (!open) return null;

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const activeEventForDraft = dateEvents[draftDate] || 'Normal Day';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-olive-900/50 backdrop-blur-[2px]"
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-sage-200 bg-[#fffdf9] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sage-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-olive-700 text-white">
              <Calendar className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-olive-900">Prep &amp; Event Calendar</h3>
              <p className="text-xs text-sage-600">Pick a date or tag Exam / Fest days</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-sage-600 hover:bg-sage-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Month Navigation */}
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              className="rounded-lg border border-sage-200 p-1.5 text-olive-800 hover:bg-sage-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-sm font-bold text-olive-900">{monthLabel}</div>
            <button
              type="button"
              onClick={nextMonth}
              className="rounded-lg border border-sage-200 p-1.5 text-olive-800 hover:bg-sage-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-bold uppercase text-sage-500">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="h-10" />;
              const isSelected = cell.iso === draftDate;
              const ev = dateEvents[cell.iso];
              const evMeta = EVENT_OPTIONS.find((o) => o.id === ev);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setDraftDate(cell.iso)}
                  className={`relative flex h-10 flex-col items-center justify-center rounded-xl text-xs font-semibold transition ${
                    isSelected
                      ? 'bg-[#631729] text-white shadow-xs'
                      : cell.isWeekend
                      ? 'bg-saffron-50/70 text-saffron-800 hover:bg-saffron-100'
                      : 'bg-white text-olive-900 hover:bg-sage-100'
                  }`}
                >
                  <span>{cell.day}</span>
                  {evMeta?.dot && (
                    <span
                      className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-amber-300' : evMeta.dot
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Tag Event for Selected Date */}
          <div className="mt-4 rounded-xl border border-sage-200 bg-sage-50/60 p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-bold text-olive-900">Tag for {draftDate}</span>
              <span className="text-sage-600">{activeEventForDraft}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EVENT_OPTIONS.map((opt) => {
                const active = activeEventForDraft === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSaveDateEvent(draftDate, opt.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-[#631729] text-white'
                        : 'border border-sage-200 bg-white text-olive-800 hover:bg-sage-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-sage-200 bg-sage-50/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-sage-300 bg-white px-4 py-2 text-xs font-semibold text-olive-900 hover:bg-sage-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectDateAndEvent(draftDate, dateEvents[draftDate] || 'Normal Day');
              onClose();
            }}
            className="rounded-xl bg-[#631729] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e1120]"
          >
            Forecast for {draftDate}
          </button>
        </div>
      </div>
    </div>
  );
}
