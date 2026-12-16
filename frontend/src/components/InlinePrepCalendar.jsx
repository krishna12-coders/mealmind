import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight, Plus, Star, Trash2, X } from 'lucide-react';

const INDIA_NATIONAL_HOLIDAYS = {
  '2026-01-26': 'Republic Day',
  '2026-03-04': 'Holi',
  '2026-03-21': 'Id-ul-Fitr',
  '2026-04-03': 'Good Friday',
  '2026-05-01': 'Maharashtra / Labour Day',
  '2026-08-15': 'Independence Day',
  '2026-10-02': 'Gandhi Jayanti',
  '2026-10-20': 'Dussehra',
  '2026-11-08': 'Diwali',
  '2026-11-24': 'Guru Nanak Jayanti',
  '2026-12-25': 'Christmas Day',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function InlinePrepCalendar({
  selectedDate,
  customHolidays,
  eventTag = 'Normal Day',
  onEventTagChange,
  onAddCustomHoliday,
  onRemoveCustomHoliday,
  onSelectDate,
}) {
  const initial = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date('2026-12-05T00:00:00');
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());
  const [showAddForm, setShowAddForm] = useState(false);
  const [showImportantDates, setShowImportantDates] = useState(false);
  const [newHolidayDate, setNewHolidayDate] = useState(selectedDate || '2026-12-05');
  const [newHolidayName, setNewHolidayName] = useState('');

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
      const nationalName = INDIA_NATIONAL_HOLIDAYS[iso] || null;
      const customName = customHolidays[iso] || null;
      cells.push({
        day: d,
        iso,
        isSunday: dow === 0,
        nationalName,
        customName,
        isAnyHoliday: Boolean(nationalName || customName),
      });
    }
    return cells;
  }, [viewYear, viewMonth, customHolidays]);

  const monthHolidaysList = useMemo(() => {
    return calendarDays.filter((c) => c && (c.nationalName || c.customName));
  }, [calendarDays]);

  const allImportantDates = useMemo(() => {
    const merged = [];
    Object.entries(INDIA_NATIONAL_HOLIDAYS).forEach(([iso, name]) => {
      merged.push({ iso, name, kind: 'National' });
    });
    Object.entries(customHolidays || {}).forEach(([iso, name]) => {
      merged.push({ iso, name, kind: 'Custom' });
    });
    merged.sort((a, b) => a.iso.localeCompare(b.iso));
    return merged;
  }, [customHolidays]);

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

  function handleAddSubmit(e) {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayName.trim()) return;
    onAddCustomHoliday(newHolidayDate, newHolidayName.trim());
    setNewHolidayName('');
    setShowAddForm(false);
  }

  const selectedNational = INDIA_NATIONAL_HOLIDAYS[selectedDate];
  const selectedCustom = customHolidays[selectedDate];
  const selectedIsSunday = selectedDate
    ? new Date(`${selectedDate}T00:00:00`).getDay() === 0
    : false;

  return (
    <div className="rounded-2xl border border-sage-200 bg-white p-4 shadow-2xs sm:p-5 lg:col-span-2">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-sage-100">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-olive-700 text-white">
            <Calendar className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-olive-900 sm:text-base">
              Prep Calendar &amp; Holidays
            </h3>
            <p className="text-[11px] text-sage-600">
              {selectedNational
                ? `National Holiday: ${selectedNational}`
                : selectedCustom
                ? `Custom Holiday: ${selectedCustom}`
                : selectedIsSunday
                ? `${selectedDate} • Sunday`
                : `Selected: ${selectedDate}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImportantDates((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              showImportantDates
                ? 'border-olive-700 bg-olive-700 text-white'
                : 'border-sage-300 bg-sage-50 text-olive-900 hover:bg-sage-100'
            }`}
          >
            <Star className="h-3.5 w-3.5 text-saffron-500" />
            Important Dates ({allImportantDates.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setNewHolidayDate(selectedDate || '2026-12-05');
              setShowAddForm((v) => !v);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-saffron-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-saffron-600"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Custom Holiday
          </button>
          <div className="flex items-center gap-1 rounded-xl border border-sage-200 bg-sage-50 p-0.5">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="rounded-lg p-1 text-olive-800 hover:bg-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[108px] text-center text-xs font-bold text-olive-900">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="rounded-lg p-1 text-olive-800 hover:bg-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Add Custom Holiday Inline Form */}
      <AnimatePresence>
        {showAddForm && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            onSubmit={handleAddSubmit}
            className="mt-3 flex flex-wrap items-end gap-2.5 overflow-hidden rounded-xl border border-saffron-200 bg-saffron-50/60 p-3"
          >
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-olive-900">Date</label>
            <input
              type="date"
              required
              value={newHolidayDate}
              onChange={(e) => setNewHolidayDate(e.target.value)}
              className="rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs font-medium text-olive-900"
            />
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="mb-1 block text-[11px] font-semibold text-olive-900">
              Holiday Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g., College Annual Day / Local Bandh"
              value={newHolidayName}
              onChange={(e) => setNewHolidayName(e.target.value)}
              className="w-full rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-xs text-olive-900"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#631729] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4e1120]"
          >
            Save Holiday
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm(false)}
            className="rounded-lg border border-sage-300 bg-white p-1.5 text-sage-600 hover:bg-sage-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </motion.form>
      )}
      </AnimatePresence>

      {/* Important Dates Quick Jump Panel */}
      <AnimatePresence>
        {showImportantDates && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-3 overflow-hidden rounded-xl border border-sage-200 bg-sage-50/70 p-3"
          >
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-olive-900">
              <span>Important Dates (National &amp; Custom Holidays)</span>
              <button
                type="button"
                onClick={() => setShowImportantDates(false)}
                className="text-sage-600 hover:text-olive-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
              {allImportantDates.map((d) => (
                <button
                  key={`${d.kind}-${d.iso}`}
                  type="button"
                  onClick={() => {
                    const dt = new Date(`${d.iso}T00:00:00`);
                    setViewYear(dt.getFullYear());
                    setViewMonth(dt.getMonth());
                    onSelectDate(d.iso, true);
                    setShowImportantDates(false);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:-translate-y-0.5 ${
                    d.kind === 'Custom'
                      ? 'border-purple-200 bg-purple-100 text-purple-900 hover:bg-purple-200'
                      : 'border-saffron-200 bg-saffron-100 text-saffron-900 hover:bg-saffron-200'
                  }`}
                >
                  {d.iso} · {d.name}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Weekday Row */}
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wide">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className={`py-1 ${w === 'Sun' ? 'text-rose-600' : 'text-sage-500'}`}
          >
            {w}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <motion.div
        key={monthLabel}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="grid grid-cols-7 gap-1"
      >
        {calendarDays.map((cell, idx) => {
          if (!cell) return <div key={`empty-${idx}`} className="h-11" />;
          const isSelected = cell.iso === selectedDate;
          const titleText =
            cell.nationalName ||
            cell.customName ||
            (cell.isSunday ? 'Sunday' : cell.iso);

          let cellStyle = 'bg-sage-50/40 text-olive-900 hover:bg-sage-100 border-transparent';
          if (isSelected) {
            cellStyle = 'bg-[#631729] text-white border-[#631729] shadow-xs';
          } else if (cell.nationalName) {
            cellStyle = 'bg-saffron-100 text-saffron-900 border-saffron-300 hover:bg-saffron-200/70';
          } else if (cell.customName) {
            cellStyle = 'bg-purple-100 text-purple-900 border-purple-300 hover:bg-purple-200/70';
          } else if (cell.isSunday) {
            cellStyle = 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100';
          }

          return (
            <motion.button
              key={cell.iso}
              type="button"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.94 }}
              title={titleText}
              onClick={() => onSelectDate(cell.iso, cell.isAnyHoliday)}
              className={`relative flex h-11 cursor-pointer flex-col items-center justify-center rounded-xl border text-xs font-bold transition ${cellStyle}`}
            >
              <span>{cell.day}</span>
              {(cell.nationalName || cell.customName || cell.isSunday) && (
                <span className="mt-0.5 flex items-center gap-0.5">
                  {cell.nationalName && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-amber-300' : 'bg-saffron-600'
                      }`}
                    />
                  )}
                  {cell.customName && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-purple-200' : 'bg-purple-600'
                      }`}
                    />
                  )}
                  {cell.isSunday && !cell.nationalName && !cell.customName && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? 'bg-rose-200' : 'bg-rose-500'
                      }`}
                    />
                  )}
                </span>
              )}
            </motion.button>
          );
        })}
      </motion.div>

      {/* Legend + Month Holidays List */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sage-100 pt-3 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-sage-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Sunday
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-saffron-600" /> National Holiday
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-purple-600" /> Custom Holiday
          </span>
        </div>

        {onEventTagChange && (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-sage-600">Campus Event:</span>
            <select
              value={eventTag}
              onChange={(e) => onEventTagChange(e.target.value)}
              className="rounded-lg border border-sage-200 bg-sage-50 px-2 py-1 text-[11px] font-semibold text-olive-900"
            >
              <option value="Normal Day">Normal Day</option>
              <option value="Exam Week">Exam Week (-25%)</option>
              <option value="College Fest">College Fest (+35%)</option>
              <option value="Hostel Vacation">Hostel Vacation (-50%)</option>
              <option value="Special Menu">Special Menu (+20%)</option>
            </select>
          </div>
        )}

        {monthHolidaysList.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {monthHolidaysList.map((h) => (
              <span
                key={h.iso}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                  h.nationalName
                    ? 'bg-saffron-100 text-saffron-800'
                    : 'bg-purple-100 text-purple-800'
                }`}
              >
                <span>
                  {h.day} {new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', { month: 'short' })}:{' '}
                  {h.nationalName || h.customName}
                </span>
                {h.customName && (
                  <button
                    type="button"
                    onClick={() => onRemoveCustomHoliday(h.iso)}
                    title="Remove custom holiday"
                    className="hover:text-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
