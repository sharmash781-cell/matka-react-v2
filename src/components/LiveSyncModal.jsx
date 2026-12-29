import React, { useMemo, useState } from 'react';
import { useChart, sortChartsByMarketTime, getChartDisplayName, useActiveTab } from '../context/ChartContext';
import { X, RefreshCw, Radio, CheckCircle2, Clock, CircleSlash, ArrowUpRight } from 'lucide-react';

const getTodayIstDayIndex = () => {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  const jsDay = ist.getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7; // 0=Mon..6=Sun
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const formatSyncTime = (iso) => {
  if (!iso) return 'Synced with bundled live data';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'Live';
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return 'Live';
  }
};

export const LiveSyncModal = ({ isOpen, onClose }) => {
  const { charts = {}, lastAutoSyncAt, syncLiveChart, setActiveChartName } = useChart();
  const { setActiveTab } = useActiveTab();
  const [syncingKey, setSyncingKey] = useState(null);

  const todayCol = useMemo(() => getTodayIstDayIndex(), []);

  const rows = useMemo(() => {
    const jodiKeys = sortChartsByMarketTime(
      Object.keys(charts).filter((k) => !/\(PANA\)$/i.test(k)),
      charts
    );

    return jodiKeys.map((key) => {
      const ch = charts[key];
      const grid = ch?.data || [];
      const cols = ch?.cols || 7;
      const lastRow = grid[grid.length - 1] || [];
      const panaKey = `${key} (PANA)`;
      const panaChart = charts[panaKey];
      const panaLastRow = panaChart?.data?.[panaChart.data.length - 1] || [];

      const isOff = todayCol >= cols;
      const rawCell = isOff ? null : lastRow[todayCol];
      const val = (rawCell?.val || '').toString().trim();
      const panaCell = isOff ? null : panaLastRow[todayCol];
      const op = (panaCell?.openPana || '').toString().trim();
      const cp = (panaCell?.closePana || '').toString().trim();

      let status = 'pending';
      if (isOff || val === '*' || val === '**' || val.toUpperCase() === 'X') {
        status = 'off';
      } else if (/^\d{2}$/.test(val)) {
        status = 'full';
      } else if (/^\d$/.test(val) || /^\d{3}$/.test(op)) {
        status = 'open';
      }

      return {
        key,
        name: getChartDisplayName(key, ch),
        status,
        val,
        op,
        cp,
        rowsCount: grid.length
      };
    });
  }, [charts, todayCol]);

  if (!isOpen) return null;

  const fullCount = rows.filter((r) => r.status === 'full').length;
  const openCount = rows.filter((r) => r.status === 'open').length;
  const pendingCount = rows.filter((r) => r.status === 'pending').length;

  const handleRefreshOne = async (key) => {
    if (!syncLiveChart || syncingKey) return;
    setSyncingKey(key);
    try {
      await syncLiveChart(key);
    } finally {
      setSyncingKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3">
      <div className="w-full max-w-lg bg-slate-950 border-2 border-emerald-500/50 rounded-3xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 px-4 py-3 border-b border-emerald-500/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="bg-emerald-500/20 border border-emerald-400/60 p-2 rounded-2xl text-emerald-300">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-white">
                Today&apos;s Live Sync Status ({DAY_LABELS[todayCol]})
              </h2>
              <p className="text-[11px] font-mono text-emerald-300">
                Last Sync: {formatSyncTime(lastAutoSyncAt)} • Full: {fullCount} | Open: {openCount} | Pending: {pendingCount}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close Live Sync Status"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Market Status List */}
        <div className="p-3 space-y-1.5 max-h-[62vh] overflow-y-auto font-mono">
          {rows.map((r) => (
            <div
              key={r.key}
              className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-2xl px-3 py-2"
            >
              <button
                type="button"
                onClick={() => {
                  if (setActiveChartName) setActiveChartName(r.key);
                  setActiveTab('editor');
                  onClose();
                }}
                className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
              >
                {r.status === 'full' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                {r.status === 'open' && <Clock className="w-4 h-4 text-amber-400 shrink-0" />}
                {r.status === 'pending' && <Clock className="w-4 h-4 text-slate-500 shrink-0" />}
                {r.status === 'off' && <CircleSlash className="w-4 h-4 text-slate-600 shrink-0" />}
                <div className="min-w-0">
                  <div className="text-xs font-black text-white group-hover:text-sky-300 truncate flex items-center gap-1">
                    <span>{r.name}</span>
                    <ArrowUpRight className="w-3 h-3 opacity-50 group-hover:opacity-100" />
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {r.status === 'full'
                      ? `${r.op ? `${r.op}-` : ''}${r.val}${r.cp ? `-${r.cp}` : ''}`
                      : r.status === 'open'
                      ? `Open ${r.val || ''}${r.op ? ` (${r.op})` : ''} — Close pending`
                      : r.status === 'off'
                      ? 'Market Off / Holiday'
                      : 'Waiting for today\'s Open'}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`text-[9px] font-black px-2 py-0.5 rounded-full border uppercase ${
                    r.status === 'full'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                      : r.status === 'open'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                      : r.status === 'off'
                      ? 'bg-slate-800 text-slate-500 border-slate-700'
                      : 'bg-slate-800/80 text-slate-300 border-slate-700'
                  }`}
                >
                  {r.status === 'full' ? r.val : r.status === 'open' ? `OPEN ${r.val}` : r.status.toUpperCase()}
                </span>
                <button
                  type="button"
                  onClick={() => handleRefreshOne(r.key)}
                  disabled={syncingKey !== null}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 disabled:opacity-40 cursor-pointer"
                  title={`Sync ${r.name} live`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingKey === r.key ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
