import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useChart, sortChartsByMarketTime, getChartDisplayName } from '../context/ChartContext';
import { Archive, Table, Zap, Brain, Trash2, Hash, PlusCircle, X } from 'lucide-react';

export const ChartStore = () => {
  const {
    charts = {},
    setActiveChartName,
    deleteChart,
    clearAllCharts,
    setActiveTab,
    saveChart,
    importRawData,
    setShowAdminModal
  } = useChart();
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newChartType, setNewChartType] = useState('jodi'); // 'jodi' | 'pana'
  const [newRawPaste, setNewRawPaste] = useState('');
  const [newRows, setNewRows] = useState(500);
  const [newCols, setNewCols] = useState(7);
  const [chartFilter, setChartFilter] = useState('all'); // 'all' | 'jodi' | 'pana'
  const [searchTerm, setSearchTerm] = useState('');
  const [chartToDelete, setChartToDelete] = useState(null);
  const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);

  const safeCharts = charts && typeof charts === 'object' ? charts : {};
  const filledCountMap = useMemo(() => {
    const counts = {};
    Object.keys(safeCharts).forEach((k) => {
      const ch = safeCharts[k];
      let n = 0;
      if (ch && Array.isArray(ch.data)) {
        for (let r = 0; r < ch.data.length; r++) {
          const row = ch.data[r];
          if (!Array.isArray(row)) continue;
          for (let c = 0; c < row.length; c++) {
            const cell = row[c];
            if (
              cell &&
              ((cell.val && cell.val !== '') ||
                (cell.openPana && cell.openPana !== '') ||
                (cell.closePana && cell.closePana !== ''))
            ) {
              n++;
            }
          }
        }
      }
      counts[k] = n;
    });
    return counts;
  }, [charts]);
  const allChartKeys = useMemo(() => sortChartsByMarketTime(Object.keys(safeCharts)), [charts]);
  const jodiCount = allChartKeys.filter((k) => safeCharts[k]?.chartType !== 'pana').length;
  const panaCount = allChartKeys.filter((k) => safeCharts[k]?.chartType === 'pana').length;
  const chartKeys = allChartKeys.filter((k) => {
    const term = searchTerm.trim().toUpperCase();
    if (term && !getChartDisplayName(k, safeCharts[k]).toUpperCase().includes(term)) return false;
    if (chartFilter === 'pana') return safeCharts[k]?.chartType === 'pana';
    if (chartFilter === 'jodi') return safeCharts[k]?.chartType !== 'pana';
    return true;
  });

  const handleOpenIn = (chartName, tab) => {
    if (!chartName) return;
    setActiveChartName(chartName);
    const targetTab = tab === 'ai-trainer' ? 'ai' : tab === 'predictor' ? 'predict' : tab;
    setActiveTab(targetTab);
  };

  const handleCreateNew = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const cleanName = newName.trim().toUpperCase();
    if (!cleanName) return;
    const r = Math.max(1, parseInt(newRows) || 500);
    const c = Math.min(8, Math.max(5, parseInt(newCols) || 7));

    if (newChartType === 'pana' && newRawPaste.trim()) {
      const ok = importRawData(cleanName, newRawPaste, c, null, 'pana');
      if (!ok) {
        const emptyData = Array.from({ length: r }, () =>
          Array.from({ length: c }, () => ({ openPana: '', val: '', closePana: '' }))
        );
        saveChart(cleanName, r, c, emptyData, 'pana', []);
      }
    } else if (newChartType === 'pana') {
      const emptyData = Array.from({ length: Math.min(r, 100) }, () =>
        Array.from({ length: c }, () => ({ openPana: '', val: '', closePana: '' }))
      );
      saveChart(cleanName, emptyData.length, c, emptyData, 'pana', []);
    } else {
      const emptyData = Array.from({ length: r }, () => Array.from({ length: c }, () => ({ val: '' })));
      saveChart(cleanName, r, c, emptyData, 'jodi', []);
    }

    setNewName('');
    setNewRawPaste('');
    setNewChartType('jodi');
    setNewRows(500);
    setNewCols(7);
    setShowNewForm(false);
    setActiveTab('editor');
  };

  return (
    <div className="space-y-4 px-2 py-2 max-w-5xl mx-auto min-h-[80vh] font-poppins relative">
      
      {/* DELETE SINGLE CHART CONFIRMATION MODAL INTERFACE */}
      {chartToDelete && createPortal(
        <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}>
          <div className="bg-slate-900 border-2 border-red-500/80 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-center my-auto">
            <div className="w-14 h-14 bg-red-500/20 border border-red-500/40 rounded-2xl flex items-center justify-center mx-auto text-red-400">
              <Trash2 className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">Confirm Delete Chart</h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="text-amber-400 font-extrabold">
                  {getChartDisplayName(chartToDelete, safeCharts[chartToDelete])} ({safeCharts[chartToDelete]?.chartType === 'pana' ? 'Pana' : 'Jodi'})
                </span>{' '}
                chart?
              </p>
              <p className="text-xs text-slate-400 mt-1">This chart will be moved to Recently Deleted Trash Bin.</p>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => setChartToDelete(null)}
                className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-200 py-2.5 rounded-xl text-xs font-bold transition active:scale-95 border border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  deleteChart(chartToDelete);
                  setChartToDelete(null);
                }}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white py-2.5 rounded-xl text-xs font-black transition active:scale-95 shadow-lg flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" /> Move to Trash
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* WIPE ALL CHARTS CONFIRMATION MODAL INTERFACE */}
      {showClearAllConfirm && createPortal(
        <div className="fixed inset-0 z-[999999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}>
          <div className="bg-slate-900 border-2 border-red-500/80 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-center my-auto">
            <div className="w-14 h-14 bg-red-500/20 border border-red-500/40 rounded-2xl flex items-center justify-center mx-auto text-red-400">
              <Trash2 className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">Wipe Entire Chart Store</h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                Are you sure you want to delete <span className="text-red-400 font-extrabold">ALL market charts</span> permanently from your store?
              </p>
              <p className="text-xs text-slate-400 mt-1">All saved grids and records will be deleted.</p>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => setShowClearAllConfirm(false)}
                className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-200 py-2.5 rounded-xl text-xs font-bold transition active:scale-95 border border-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  clearAllCharts();
                  setShowClearAllConfirm(false);
                }}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white py-2.5 rounded-xl text-xs font-black transition active:scale-95 shadow-lg flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" /> Yes, Wipe All
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Store Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-3.5 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-yellow-500/20 border border-yellow-500/30 rounded-2xl">
            <Archive className="w-6 h-6 text-yellow-400" />
          </div>
          <div>
            <h2 className="text-lg font-black text-white">Chart Store Repository</h2>
            <p className="text-[10px] text-slate-400 font-mono">
              {chartKeys.length} active market charts in storage
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto flex-wrap">
          {chartKeys.length > 0 && (
            <button
              onClick={() => setShowClearAllConfirm(true)}
              className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-black transition-all active:scale-95 shrink-0 bg-red-950/80 hover:bg-red-900 text-red-300 border border-red-800"
              title="Wipe all charts permanently"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear All Store
            </button>
          )}

          <button
            onClick={() => setShowAdminModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95 shrink-0 border bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700"
            title="Repository Settings & Backup"
          >
            <Archive className="w-4 h-4 text-amber-400" />
            <span>Manage Store &amp; Backup</span>
          </button>

          <button
            onClick={() => setShowNewForm(prev => !prev)}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl text-xs font-black shadow-md transition-all active:scale-95 shrink-0"
          >
            <PlusCircle className="w-4 h-4" /> {showNewForm ? 'Cancel' : '+ Create New Chart'}
          </button>
        </div>
      </div>

      {/* Filter Tabs: All / Jodi Charts / Pana Charts */}
      <div className="flex items-center gap-2 flex-wrap">
        {[
          { id: 'all', label: `All Charts (${allChartKeys.length})`, activeCls: 'bg-amber-500 text-slate-950 border-amber-300' },
          { id: 'jodi', label: `Jodi Charts (${jodiCount})`, activeCls: 'bg-blue-600 text-white border-blue-400' },
          { id: 'pana', label: `Pana Charts (${panaCount})`, activeCls: 'bg-purple-600 text-white border-purple-400' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setChartFilter(tab.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-black border transition active:scale-95 ${
              chartFilter === tab.id
                ? `${tab.activeCls} shadow-md`
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="🔍 Search market..."
          className="ml-auto w-full sm:w-52 bg-slate-900 border border-slate-800 focus:border-purple-400 text-white placeholder-slate-500 rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
        />
      </div>

      {/* New Chart Form */}
      {showNewForm && (
        <form onSubmit={handleCreateNew} className="bg-slate-900 border-2 border-emerald-500/80 rounded-2xl p-4 space-y-3 shadow-2xl animate-fadeIn">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-emerald-400 uppercase tracking-wider">➕ Create New Chart</h3>
            <button type="button" onClick={() => setShowNewForm(false)} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
          </div>

          {/* Chart Type Selector: Jodi Chart vs Pana Chart */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setNewChartType('jodi');
                setNewRows(500);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-black border-2 transition active:scale-95 ${
                newChartType === 'jodi'
                  ? 'bg-blue-600/25 border-blue-400 text-blue-200 shadow-md'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              📊 Jodi Chart
            </button>
            <button
              type="button"
              onClick={() => {
                setNewChartType('pana');
                setNewRows(50);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-black border-2 transition active:scale-95 ${
                newChartType === 'pana'
                  ? 'bg-purple-600/25 border-purple-400 text-purple-200 shadow-md'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              🎰 Pana Chart
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            <input
              type="text"
              autoFocus
              placeholder={newChartType === 'pana' ? 'ENTER PANA CHART NAME (e.g. SRIDEVI PANA)' : 'ENTER CHART NAME (e.g. KALYAN NIGHT)'}
              value={newName}
              onChange={(e) => setNewName(e.target.value.toUpperCase())}
              className="bg-slate-950 border border-slate-700 text-amber-300 font-black rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-emerald-400 uppercase tracking-wide"
            />

            {newChartType === 'pana' && (
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-purple-300 uppercase tracking-wider">
                  Optional: Paste DPBoss Pana Data (or leave blank for empty grid)
                </label>
                <textarea
                  rows={4}
                  value={newRawPaste}
                  onChange={(e) => setNewRawPaste(e.target.value)}
                  placeholder="Paste DPBoss panel rows (with DD-MM-YYYY To DD-MM-YYYY dates) or 334-08-440 format..."
                  className="w-full bg-slate-950 border border-purple-500/50 focus:border-purple-400 text-white font-mono text-[11px] rounded-xl p-2.5 outline-none"
                />
              </div>
            )}

            <div className="flex gap-2 items-center flex-wrap">
              <label className="text-[10px] text-slate-400 font-bold">ROWS:</label>
              <input type="number" value={newRows} onChange={(e) => setNewRows(e.target.value)}
                className="w-16 bg-slate-950 border border-slate-700 text-white font-mono font-bold text-center py-1.5 rounded-lg text-xs" />
              <label className="text-[10px] text-slate-400 font-bold ml-1">COLS:</label>
              <input type="number" value={newCols} onChange={(e) => setNewCols(e.target.value)}
                className="w-14 bg-slate-950 border border-slate-700 text-white font-mono font-bold text-center py-1.5 rounded-lg text-xs" />
              <button type="submit"
                className="ml-auto bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-black shadow-md transition-all active:scale-95">
                {newChartType === 'pana' ? (newRawPaste.trim() ? 'Import & Open Pana Chart' : 'Create Blank Pana Chart') : 'Create & Open Grid'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Chart Cards or Clean Empty State */}
      {chartKeys.length === 0 ? (
        <div className="bg-slate-900/90 border-2 border-dashed border-slate-800 rounded-3xl text-center py-14 px-6 text-slate-400 shadow-2xl space-y-4 max-w-xl mx-auto my-6">
          <div className="w-16 h-16 bg-amber-500/10 border border-amber-500/30 rounded-3xl flex items-center justify-center mx-auto text-amber-400 shadow-inner">
            <Archive className="w-8 h-8" />
          </div>
          <div>
            <h3 className="font-black text-white text-lg">No Active Charts in Store</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
              Your active chart repository is empty. Create a new chart or clone a preset from the backup library below!
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 flex-wrap pt-2">
            <button
              onClick={() => setShowNewForm(true)}
              className="bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black px-5 py-2.5 rounded-xl text-xs shadow-lg transition-all active:scale-95 inline-flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" /> + Create First Chart
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pb-4">
          {chartKeys.map((name) => {
            const chart = safeCharts[name] || {};
            const rows = chart.rows || (chart.data ? chart.data.length : 500);
            const cols = chart.cols || (chart.data && chart.data[0] ? chart.data[0].length : 7);
            
            const filledCount = filledCountMap[name] || 0;
            const isPana = chart.chartType === 'pana';
            const displayTitle = getChartDisplayName(name, chart);

            return (
              <div key={name}
                className={`bg-slate-900 border border-slate-800 border-l-4 ${
                  isPana ? 'border-l-purple-500 hover:border-purple-400/70' : 'border-l-blue-500 hover:border-blue-400/70'
                } rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-xl transition-all duration-200 hover:-translate-y-0.5`}
              >
                {/* Chart Name & Delete Button */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-base font-black text-amber-400 tracking-wide uppercase leading-snug">{displayTitle}</h3>
                      <span
                        className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border uppercase ${
                          isPana
                            ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                            : 'bg-blue-500/15 border-blue-400/40 text-blue-300'
                        }`}
                      >
                        {isPana ? 'PANA' : 'JODI'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      Updated: {chart.updatedAt ? new Date(chart.updatedAt).toLocaleDateString() : 'Today'}
                    </div>
                  </div>
                  <button
                    onClick={() => setChartToDelete(name)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition bg-slate-950 border-slate-800 text-red-400 hover:bg-red-950 hover:border-red-600 active:scale-95"
                    title={`Delete ${name}`}
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>

                {/* Grid Metadata Badges */}
                <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-300">
                  <span className="bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-800 flex items-center gap-1">
                    <Hash className="w-3 h-3 text-blue-400" /> {rows} × {cols} Grid
                  </span>
                  <span className="bg-slate-950 px-2 py-0.5 rounded-lg border border-slate-800 flex items-center gap-1">
                    <Table className="w-3 h-3 text-emerald-400" /> {filledCount} cells filled
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-800/80">
                  <button onClick={() => handleOpenIn(name, 'editor')}
                    className="flex items-center justify-center gap-1 bg-slate-800 hover:bg-slate-700 text-blue-300 border border-slate-700 py-2 rounded-xl text-[11px] font-extrabold transition">
                    <Table className="w-3.5 h-3.5" /> Edit Chart
                  </button>
                  <button onClick={() => handleOpenIn(name, 'ai')}
                    className="flex items-center justify-center gap-1 bg-slate-800 hover:bg-slate-700 text-purple-300 border border-slate-700 py-2 rounded-xl text-[11px] font-extrabold transition">
                    <Brain className="w-3.5 h-3.5" /> AI Train
                  </button>
                  <button onClick={() => handleOpenIn(name, 'predict')}
                    className="col-span-2 flex items-center justify-center gap-1.5 bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 hover:opacity-90 text-white py-2 rounded-xl text-[11px] font-black shadow-md">
                    <Zap className="w-3.5 h-3.5" /> {isPana ? `Launch ${displayTitle} Pana Predictor` : 'Launch Predictor'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
};

