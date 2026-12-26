import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useChart, getChartDisplayName, sortChartsByMarketTime } from '../context/ChartContext';
import { Lock, ShieldCheck, ShieldAlert, X, PlusCircle, Trash2, Table, Save, FileText, Download, Upload, LogOut, CheckCircle, RefreshCw, Key, Copy, Edit3, Plus, Share2 } from 'lucide-react';
import { JWALA_APP_VERSION } from '../config/supabaseConfig';
import { checkForAppUpdate, applyAppUpdate } from '../utils/jwalaUpdater';

export const AdminModal = () => {
  const {
    showAdminModal,
    setShowAdminModal,
    isAdminLoggedIn,
    loginAdmin,
    logoutAdmin,
    charts = {},
    saveChart,
    deleteChart,
    resetToDefaultCharts,
    clearAllCharts,
    setActiveChartName,
    setActiveTab,
    importRawData,
    recentlyDeleted = {},
    restoreDeletedChart,
    permanentDeleteFromTrash,
    importTrashCharts,
    importPresetChart,
    importExtraPresetChart,
    importAllExtraPresets,
    EXTRA_PRESETS_CATALOG = [],
    resetChartToLatest,
    BUILTIN_PRESETS_LIBRARY = {}
  } = useChart();

  const [passcode, setPasscode] = useState('');
  const [loginError, setLoginError] = useState('');
  const [activeAdminTab, setActiveAdminTab] = useState('create'); // 'create', 'manage', 'presets', 'trash', 'backup'

  // Create Chart Form State
  const [chartName, setChartName] = useState('');
  const [chartType, setChartType] = useState('jodi'); // 'jodi' | 'pana'
  const [rows, setRows] = useState(500);
  const [cols, setCols] = useState(7);
  const [rawText, setRawText] = useState('');
  const [isImportMode, setIsImportMode] = useState(false);
  const [adminMsg, setAdminMsg] = useState('');
  const [chartToDelete, setChartToDelete] = useState(null);
  const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);

  // Editing / Renaming Modal State
  const [editingChartName, setEditingChartName] = useState(null);
  const [newChartNameInput, setNewChartNameInput] = useState('');

  // In-app OTA update checker state
  const [otaBusy, setOtaBusy] = useState(false);
  const [otaProgress, setOtaProgress] = useState(null);

  // Presets Library filter/search/loading state
  const [presetFilter, setPresetFilter] = useState('all'); // 'all' | 'core' | 'extra'
  const [presetSearch, setPresetSearch] = useState('');
  const [presetBusyKey, setPresetBusyKey] = useState(null);

  const handleManualUpdateCheck = async () => {
    if (otaBusy) return;
    setOtaBusy(true);
    setOtaProgress(null);
    try {
      const res = await checkForAppUpdate();
      if (!res.ok) {
        setAdminMsg(`⚠️ ${res.error || 'Could not check for updates.'}`);
      } else if (res.hasUpdate) {
        setAdminMsg(`⬇️ Downloading Jwala v${res.latestVersion}...`);
        const applied = await applyAppUpdate(res, (pct) => setOtaProgress(pct));
        if (!applied.ok) {
          setAdminMsg(`⚠️ ${applied.error || 'Update failed.'}`);
        }
      } else {
        setAdminMsg(`✅ Jwala v${res.currentVersion} is already up to date!`);
      }
    } finally {
      setOtaBusy(false);
      setOtaProgress(null);
    }
  };

  if (!showAdminModal) return null;

  const handleLoginSubmit = (e) => {
    e?.preventDefault();
    const res = loginAdmin(passcode);
    if (res.success) {
      setLoginError('');
      setPasscode('');
    } else {
      setLoginError('Invalid Admin Passcode!');
    }
  };

  const handleCreateChart = (e) => {
    e?.preventDefault();
    const cleanName = chartName.trim().toUpperCase();
    if (!cleanName) {
      setAdminMsg('⚠️ Please enter a valid Chart Name!');
      return;
    }

    if (isImportMode && rawText.trim()) {
      const success = importRawData(cleanName, rawText, cols, chartType === 'pana' ? null : rows, chartType);
      if (success) {
        setAdminMsg(`✅ Created and published ${chartType === 'pana' ? 'Pana' : 'Jodi'} chart "${cleanName}"! Opening Grid...`);
        setChartName('');
        setRawText('');
        setTimeout(() => {
          setShowAdminModal(false);
          setActiveTab('editor');
        }, 800);
      } else {
        setAdminMsg(`❌ Failed to extract ${chartType === 'pana' ? 'Pana' : 'Jodi'} data from raw text.`);
      }
    } else {
      const r = Math.max(1, parseInt(rows) || (chartType === 'pana' ? 50 : 500));
      const c = Math.min(8, Math.max(5, parseInt(cols) || 7));
      const emptyGrid = Array.from({ length: r }, () =>
        Array.from({ length: c }, () =>
          chartType === 'pana' ? { openPana: '', val: '', closePana: '' } : { val: '' }
        )
      );
      saveChart(cleanName, r, c, emptyGrid, chartType, []);
      setAdminMsg(`✅ Created and published ${chartType === 'pana' ? 'Pana' : 'Jodi'} chart "${cleanName}" (${r}x${c})! Opening Grid...`);
      setChartName('');
      setTimeout(() => {
        setShowAdminModal(false);
        setActiveTab('editor');
      }, 800);
    }
  };

  const handleAppendRows = (name, count) => {
    const chart = charts[name];
    if (!chart || !chart.data) return;
    const isPana = chart.chartType === 'pana';
    const c = chart.cols || (chart.data[0] ? chart.data[0].length : 7);
    const extraGrid = Array.from({ length: count }, () =>
      Array.from({ length: c }, () => (isPana ? { openPana: '', val: '', closePana: '' } : { val: '' }))
    );
    const newGrid = [...chart.data, ...extraGrid];
    const displayName = getChartDisplayName(name, chart);
    saveChart(displayName, newGrid.length, c, newGrid, isPana ? 'pana' : 'jodi', Array.isArray(chart.dates) ? [...chart.dates] : []);
    setAdminMsg(`✅ Appended +${count} empty rows to "${displayName}"${isPana ? ' (PANA)' : ''} (Total: ${newGrid.length} Rows)`);
  };

  const handleCloneChart = (name) => {
    const chart = charts[name];
    if (!chart || !chart.data) return;
    const baseDisplay = getChartDisplayName(name, chart);
    const cloneDisplay = `${baseDisplay} COPY`;
    const isPana = chart.chartType === 'pana';
    const c = chart.cols || (chart.data[0] ? chart.data[0].length : 7);
    const clonedData = chart.data.map((row) =>
      Array.isArray(row) ? row.map((cell) => (cell && typeof cell === 'object' ? { ...cell } : { val: '' })) : []
    );
    saveChart(
      cloneDisplay,
      clonedData.length,
      c,
      clonedData,
      isPana ? 'pana' : 'jodi',
      Array.isArray(chart.dates) ? [...chart.dates] : []
    );
    setAdminMsg(`✅ Cloned "${baseDisplay}" to "${cloneDisplay}"${isPana ? ' (PANA)' : ''}!`);
  };

  const handleRenameSubmit = (oldName) => {
    const cleanNew = newChartNameInput.trim().toUpperCase();
    const chart = charts[oldName];
    const oldDisplay = getChartDisplayName(oldName, chart);
    if (!cleanNew || cleanNew === oldDisplay) {
      setEditingChartName(null);
      return;
    }
    if (!chart) return;
    saveChart(cleanNew, chart.rows || chart.data.length, chart.cols || 7, chart.data, chart.chartType || 'jodi', chart.dates || []);
    deleteChart(oldName);
    setEditingChartName(null);
    setNewChartNameInput('');
    setAdminMsg(`✅ Renamed chart from "${oldDisplay}" to "${cleanNew}"`);
  };

  const downloadJsonBlob = (payload, filename) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', url);
    downloadAnchor.setAttribute('download', filename);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportSingleChart = (name) => {
    const chart = charts[name];
    if (!chart) return;
    const safeName = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'chart';
    downloadJsonBlob({ [name]: chart }, `${safeName}_backup_${new Date().toISOString().slice(0, 10)}.json`);
    setAdminMsg(`✅ Downloaded backup for "${getChartDisplayName(name, chart)}"${chart.chartType === 'pana' ? ' (PANA)' : ''}!`);
  };

  const handleExportBackup = () => {
    const payload = {
      _format: 'matka_backup_v2',
      exportedAt: new Date().toISOString(),
      charts,
      recentlyDeleted
    };
    downloadJsonBlob(payload, `matka_charts_backup_${new Date().toISOString().slice(0, 10)}.json`);
    setAdminMsg(`✅ Exported backup with ${chartKeys.length} active charts (${panaChartCount} Pana) and ${deletedKeys.length} Trash items!`);
  };

  const handleCopyShareLink = () => {
    try {
      const encoded = encodeURIComponent(JSON.stringify(charts));
      const shareUrl = `${window.location.origin}${window.location.pathname}#share=${encoded}`;
      navigator.clipboard.writeText(shareUrl);
      setAdminMsg('📋 Copied 1-Click Mobile Share Link! Send/open this link on any mobile phone to sync all charts instantly.');
    } catch (err) {
      setAdminMsg('❌ Failed to copy share link.');
    }
  };

  const handleImportBackupFile = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const fileReader = new FileReader();
    fileReader.readAsText(file, "UTF-8");
    fileReader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (parsed && typeof parsed === 'object') {
          const isV2 = parsed._format === 'matka_backup_v2' && parsed.charts && typeof parsed.charts === 'object';
          const chartMap = isV2 ? parsed.charts : parsed;
          const keys = Object.keys(chartMap);
          let importedActive = 0;
          let importedPana = 0;
          let lastImportedKey = null;

          keys.forEach((key) => {
            const item = chartMap[key];
            if (item && Array.isArray(item.data)) {
              const resolvedType = item.chartType || (/\(PANA\)$/i.test(key) ? 'pana' : null);
              if (resolvedType === 'pana') importedPana++;
              saveChart(
                item.displayName || key,
                item.rows || item.data.length,
                item.cols || (item.data[0] ? item.data[0].length : 7),
                item.data,
                resolvedType,
                Array.isArray(item.dates) ? item.dates : []
              );
              importedActive++;
              lastImportedKey = key;
            }
          });

          let restoredTrashCount = 0;
          if (isV2 && parsed.recentlyDeleted && typeof parsed.recentlyDeleted === 'object' && importTrashCharts) {
            restoredTrashCount = importTrashCharts(parsed.recentlyDeleted);
          }

          if (lastImportedKey) {
            setActiveChartName(lastImportedKey);
          }
          setAdminMsg(
            `✅ Imported ${importedActive} chart(s) (${importedPana} Pana)${restoredTrashCount > 0 ? ` + ${restoredTrashCount} Trash item(s)` : ''} from JSON!`
          );
        }
      } catch (err) {
        setAdminMsg('❌ Invalid JSON file format.');
      }
    };
    e.target.value = '';
  };

  const chartKeys = sortChartsByMarketTime(Object.keys(charts || {}));
  const jodiChartCount = chartKeys.filter((k) => charts[k]?.chartType !== 'pana').length;
  const panaChartCount = chartKeys.filter((k) => charts[k]?.chartType === 'pana').length;
  const deletedKeys = Object.keys(recentlyDeleted || {}).sort((a, b) => {
    const tA = new Date(recentlyDeleted[a]?.deletedAt || 0).getTime();
    const tB = new Date(recentlyDeleted[b]?.deletedAt || 0).getTime();
    return tB - tA;
  });
  const presetKeys = sortChartsByMarketTime(Object.keys(BUILTIN_PRESETS_LIBRARY || {}));
  const totalPresetCount = presetKeys.length + EXTRA_PRESETS_CATALOG.length;
  const presetQuery = presetSearch.trim().toUpperCase();
  const visibleCorePresets = presetFilter === 'extra'
    ? []
    : presetKeys.filter((k) => !presetQuery || getChartDisplayName(k, BUILTIN_PRESETS_LIBRARY[k]).toUpperCase().includes(presetQuery));
  const visibleExtraPresets = presetFilter === 'core'
    ? []
    : EXTRA_PRESETS_CATALOG.filter((item) => !presetQuery || item.displayName.toUpperCase().includes(presetQuery) || item.group.toUpperCase().includes(presetQuery));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-slate-900 border-2 border-slate-700 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        
        {/* MODAL HEADER */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950/90 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-emerald-400">
              <Table className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-wide">
                Chart Repository &amp; Controls
              </h2>
              <p className="text-[10px] text-slate-400 font-mono">
                Create, Manage, Preset Backups &amp; Trash Restore
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowAdminModal(false)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">

            {/* IF LOGGED IN: ADMIN CONTROL PANEL */}
            <div className="space-y-4">

              {/* Admin Mode Header Badge & Logout */}
              <div className="flex items-center justify-between flex-wrap gap-2 bg-slate-950 border border-emerald-500/40 rounded-2xl p-3 shadow-inner">
                <div className="flex items-center gap-2">
                  <span className="bg-emerald-500 text-slate-950 text-[11px] font-black px-2.5 py-0.5 rounded-lg uppercase tracking-wider flex items-center gap-1">
                    👑 ADMIN ACTIVE
                  </span>
                </div>
                <button
                  onClick={logoutAdmin}
                  className="flex items-center gap-1 bg-red-950/80 hover:bg-red-900 border border-red-700 text-red-300 text-xs font-bold px-3 py-1.5 rounded-xl transition active:scale-95 ml-auto"
                >
                  <LogOut className="w-3.5 h-3.5" /> Logout Admin
                </button>
              </div>

              {/* Status Message Notification */}
              {adminMsg && (
                <div className="bg-slate-950 border border-emerald-500/60 text-emerald-300 text-xs p-3 rounded-xl font-bold flex items-center justify-between gap-2 animate-fadeIn">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                    {adminMsg}
                  </span>
                  <button onClick={() => setAdminMsg('')} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
                </div>
              )}

              {/* Admin Navigation Tabs */}
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 overflow-x-auto">
                <button
                  onClick={() => setActiveAdminTab('create')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-black transition flex items-center justify-center gap-1 shrink-0 ${
                    activeAdminTab === 'create'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Create
                </button>
                <button
                  onClick={() => setActiveAdminTab('manage')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-black transition flex items-center justify-center gap-1 shrink-0 ${
                    activeAdminTab === 'manage'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Table className="w-3.5 h-3.5" /> Manage ({chartKeys.length})
                </button>
                <button
                  onClick={() => setActiveAdminTab('presets')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-black transition flex items-center justify-center gap-1 shrink-0 ${
                    activeAdminTab === 'presets'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" /> Presets ({totalPresetCount})
                </button>
                <button
                  onClick={() => setActiveAdminTab('trash')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-black transition flex items-center justify-center gap-1 shrink-0 ${
                    activeAdminTab === 'trash'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Trash ({deletedKeys.length})
                </button>
                <button
                  onClick={() => setActiveAdminTab('backup')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-black transition flex items-center justify-center gap-1 shrink-0 ${
                    activeAdminTab === 'backup'
                      ? 'bg-amber-500 text-slate-950 shadow-md'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" /> Sync/JSON
                </button>
              </div>

              {/* TAB 1: CREATE CHART FOR USERS */}
              {activeAdminTab === 'create' && (
                <div className="space-y-3">
                  {/* Direct Launch Full Interactive Controls Panel Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminModal(false);
                      setActiveTab('editor');
                    }}
                    className="w-full bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-500 text-slate-950 font-black py-3 px-4 rounded-xl text-xs shadow-xl active:scale-95 transition flex items-center justify-center gap-2 border border-amber-300"
                  >
                    <PlusCircle className="w-4 h-4 text-slate-950" />
                    <span>⚡ Open Full Grid Controls &amp; Editor Options</span>
                  </button>

                  <form onSubmit={handleCreateChart} className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                        <PlusCircle className="w-4 h-4" /> Quick Publish New Market Chart
                      </h4>
                    <button
                      type="button"
                      onClick={() => setIsImportMode(!isImportMode)}
                      className={`text-[10px] font-black px-2.5 py-1 rounded-lg border transition ${
                        isImportMode ? 'bg-purple-900 border-purple-500 text-purple-200' : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      {isImportMode ? '📋 Raw Paste Mode ON' : '✏️ Blank Grid Mode'}
                    </button>
                  </div>

                  {/* Chart Type Selector: Jodi vs Pana */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setChartType('jodi');
                        setRows(500);
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-black border-2 transition ${
                        chartType === 'jodi'
                          ? 'bg-blue-600/25 border-blue-400 text-blue-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      📊 Jodi Chart
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChartType('pana');
                        setRows(50);
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-black border-2 transition ${
                        chartType === 'pana'
                          ? 'bg-purple-600/25 border-purple-400 text-purple-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      🎰 Pana Chart
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-300">Chart Market Name:</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. KALYAN NIGHT, SRIDEVI DAY, MAIN BAZAR"
                      value={chartName}
                      onChange={(e) => setChartName(e.target.value.toUpperCase())}
                      className="w-full bg-slate-900 border border-slate-700 text-amber-300 font-black rounded-xl px-3.5 py-2 text-xs outline-none focus:border-amber-400 uppercase tracking-wide"
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <label className="text-[11px] font-bold text-slate-400">Rows:</label>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={rows}
                        onChange={(e) => setRows(e.target.value)}
                        className="w-20 bg-slate-900 border border-slate-700 text-white font-mono font-bold text-center py-1.5 rounded-lg text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="text-[11px] font-bold text-slate-400">Cols (Days):</label>
                      <input
                        type="number"
                        min={5}
                        max={8}
                        value={cols}
                        onChange={(e) => setCols(e.target.value)}
                        className="w-14 bg-slate-900 border border-slate-700 text-white font-mono font-bold text-center py-1.5 rounded-lg text-xs"
                      />
                    </div>
                  </div>

                  {isImportMode && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-purple-300 flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" /> {chartType === 'pana' ? 'Paste DPBoss Pana Data (with dates or 334-08-440):' : 'Paste Raw Jodi Data Text:'}
                      </label>
                      <textarea
                        rows={4}
                        placeholder={
                          chartType === 'pana'
                            ? '05-03-2018 To 11-03-2018\n3\n3\n4\n08 4\n4\n0 ... or 334-08-440'
                            : 'Paste raw jodi numbers (e.g. 53 84 07 12 69 ** 24 65 18 90...)'
                        }
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 text-white font-mono text-xs rounded-xl p-2.5 outline-none focus:border-purple-400"
                      />
                    </div>
                  )}

                    <button
                      type="submit"
                      className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:opacity-90 text-white font-black py-2.5 rounded-xl text-xs shadow-lg active:scale-95 transition flex items-center justify-center gap-1.5"
                    >
                      <Save className="w-4 h-4" /> Quick Publish Chart
                    </button>
                  </form>
                </div>
              )}

              {/* TAB 2: MANAGE STORE CHARTS & ADMIN TOOLS */}
              {activeAdminTab === 'manage' && (
                <div className="space-y-3">
                  {/* DELETE SINGLE CHART CONFIRMATION OVERLAY */}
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
                              {getChartDisplayName(chartToDelete, charts[chartToDelete])} ({charts[chartToDelete]?.chartType === 'pana' ? 'Pana' : 'Jodi'})
                            </span>{' '}
                            chart?
                          </p>
                          <p className="text-xs text-slate-400 mt-1">This chart will be moved to the Trash tab where you can restore it anytime.</p>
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
                              setAdminMsg(`🗑️ Moved "${getChartDisplayName(chartToDelete, charts[chartToDelete])}"${charts[chartToDelete]?.chartType === 'pana' ? ' (PANA)' : ''} to Trash.`);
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

                  {/* WIPE ALL CHARTS CONFIRMATION OVERLAY */}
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

                  <div className="flex items-center justify-between flex-wrap gap-2 bg-slate-950 p-2.5 border border-slate-800 rounded-xl text-xs font-bold text-slate-300">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>Total: {chartKeys.length}</span>
                      <span className="text-[10px] font-mono bg-blue-500/15 border border-blue-400/40 text-blue-300 px-1.5 py-0.5 rounded">{jodiChartCount} Jodi</span>
                      <span className="text-[10px] font-mono bg-purple-500/20 border border-purple-400/50 text-purple-300 px-1.5 py-0.5 rounded">{panaChartCount} Pana</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {deletedKeys.length > 0 && (
                        <button
                          onClick={() => setActiveAdminTab('trash')}
                          className="flex items-center gap-1 text-[11px] bg-amber-500/15 border border-amber-500/40 text-amber-300 px-2 py-0.5 rounded-lg hover:bg-amber-500/25"
                        >
                          <RefreshCw className="w-3 h-3" /> Trash ({deletedKeys.length})
                        </button>
                      )}
                      <button
                        onClick={() => setShowClearAllConfirm(true)}
                        className="flex items-center gap-1 text-[11px] text-red-400 hover:underline"
                      >
                        <Trash2 className="w-3 h-3" /> Clear All Store
                      </button>
                    </div>
                  </div>

                  {chartKeys.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs">No charts stored yet. Create one in the "Create Chart" tab above!</div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto p-1">
                      {chartKeys.map((name) => {
                        const chart = charts[name];
                        const rCount = chart?.rows || (chart?.data ? chart.data.length : 500);
                        const cCount = chart?.cols || 7;
                        const isEditingThis = editingChartName === name;

                        return (
                          <div key={name} className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2 shadow">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              {isEditingThis ? (
                                <div className="flex items-center gap-1 flex-1">
                                  <input
                                    type="text"
                                    value={newChartNameInput}
                                    onChange={(e) => setNewChartNameInput(e.target.value.toUpperCase())}
                                    className="bg-slate-900 border border-amber-500 text-amber-300 text-xs font-bold px-2 py-1 rounded"
                                  />
                                  <button
                                    onClick={() => handleRenameSubmit(name)}
                                    className="bg-emerald-600 text-white text-[10px] font-bold px-2 py-1 rounded"
                                  >
                                    Save
                                  </button>
                                  <button
                                    onClick={() => setEditingChartName(null)}
                                    className="text-slate-400 text-[10px] px-1"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div>
                                  <div className="font-black text-amber-400 text-xs uppercase flex items-center gap-1.5">
                                    <span>{getChartDisplayName(name, chart)}</span>
                                    <span
                                      className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border ${
                                        chart?.chartType === 'pana'
                                          ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                                          : 'bg-blue-500/15 border-blue-400/40 text-blue-300'
                                      }`}
                                    >
                                      {chart?.chartType === 'pana' ? 'PANA' : 'JODI'}
                                    </span>
                                    <button
                                      onClick={() => {
                                        setEditingChartName(name);
                                        setNewChartNameInput(getChartDisplayName(name, chart));
                                      }}
                                      className="text-slate-500 hover:text-amber-300"
                                      title="Rename Chart"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono">{rCount} Rows × {cCount} Cols</div>
                                </div>
                              )}

                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    setActiveChartName(name);
                                    setShowAdminModal(false);
                                    setActiveTab('editor');
                                  }}
                                  className="bg-slate-800 hover:bg-slate-700 text-blue-300 text-[10px] font-bold px-2.5 py-1 rounded-lg"
                                >
                                  Open Grid
                                </button>
                                <button
                                  onClick={() => handleCloneChart(name)}
                                  className="bg-slate-800 hover:bg-slate-700 text-purple-300 text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1"
                                  title="Clone Chart"
                                >
                                  <Copy className="w-3 h-3" /> Clone
                                </button>
                                <button
                                  onClick={() => handleExportSingleChart(name)}
                                  className="bg-slate-800 hover:bg-slate-700 text-emerald-300 text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1"
                                  title="Download JSON Backup of this chart"
                                >
                                  <Download className="w-3 h-3" /> Backup
                                </button>
                                {BUILTIN_PRESETS_LIBRARY[name] && (
                                  <button
                                    onClick={() => {
                                      resetChartToLatest(name);
                                      setAdminMsg(`✅ Reset "${name}" to latest up-to-date chart!`);
                                    }}
                                    className="bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/60 text-[10px] font-bold px-2 py-1 rounded-lg flex items-center gap-1"
                                    title="Reset to clean up-to-date preset rows"
                                  >
                                    <RefreshCw className="w-3 h-3" /> Reset Latest
                                  </button>
                                )}
                                <button
                                  onClick={() => setChartToDelete(name)}
                                  className="bg-red-950 text-red-400 hover:bg-red-900 text-[10px] font-bold p-1 rounded-lg"
                                  title={`Delete ${name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Quick Admin Actions: Append Rows */}
                            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-900 text-[10px]">
                              <span className="text-slate-400 font-bold shrink-0">Append Empty Rows:</span>
                              <button
                                onClick={() => handleAppendRows(name, 10)}
                                className="bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700 px-2 py-0.5 rounded font-mono font-bold"
                              >
                                +10 Rows
                              </button>
                              <button
                                onClick={() => handleAppendRows(name, 25)}
                                className="bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700 px-2 py-0.5 rounded font-mono font-bold"
                              >
                                +25 Rows
                              </button>
                              <button
                                onClick={() => handleAppendRows(name, 50)}
                                className="bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700 px-2 py-0.5 rounded font-mono font-bold"
                              >
                                +50 Rows
                              </button>
                              <button
                                onClick={() => handleAppendRows(name, 100)}
                                className="bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700 px-2 py-0.5 rounded font-mono font-bold"
                              >
                                +100 Rows
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: DATA FOLDER PRESETS LIBRARY (CORE + HIGH-PASS BHOOMI & SIYA777) */}
              {activeAdminTab === 'presets' && (
                <div className="space-y-3">
                  <div className="bg-slate-950 p-3 border border-slate-800 rounded-xl text-xs font-bold text-slate-300 space-y-2.5">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div>
                        <h4 className="text-xs font-black text-amber-400 uppercase tracking-wider mb-0.5 flex items-center gap-1.5">
                          <Upload className="w-4 h-4 text-amber-400" /> Charts Database Library ({totalPresetCount})
                        </h4>
                        <p className="text-[11px] text-slate-400">
                          {presetKeys.length} Core auto-synced charts + {EXTRA_PRESETS_CATALOG.length} verified high-pass Bhoomi &amp; Siya777 markets. Add any chart with 1 tap.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(presetBusyKey)}
                        onClick={async () => {
                          setPresetBusyKey('__ALL__');
                          setAdminMsg('Adding all 19 high-pass markets to your store...');
                          try {
                            const r = await importAllExtraPresets();
                            setAdminMsg(`✅ Added ${r.added}/${r.total} high-pass markets to your store!`);
                          } finally {
                            setPresetBusyKey(null);
                          }
                        }}
                        className="bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-black px-3 py-1.5 rounded-lg shrink-0 active:scale-95 transition disabled:opacity-60"
                      >
                        {presetBusyKey === '__ALL__' ? 'Adding...' : 'Add All High-Pass'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: 'all', label: `All (${totalPresetCount})` },
                        { id: 'core', label: `Core (${presetKeys.length})` },
                        { id: 'extra', label: `High-Pass (${EXTRA_PRESETS_CATALOG.length})` }
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setPresetFilter(f.id)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition ${
                            presetFilter === f.id
                              ? 'bg-amber-500 text-slate-950 border-amber-300'
                              : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                      <input
                        type="text"
                        value={presetSearch}
                        onChange={(e) => setPresetSearch(e.target.value)}
                        placeholder="Search market..."
                        className="ml-auto w-full sm:w-44 bg-slate-900 border border-slate-700 focus:border-amber-400 text-white placeholder-slate-500 rounded-lg px-2.5 py-1 text-[11px] font-bold outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 max-h-80 overflow-y-auto p-1">
                    {visibleCorePresets.map((presetName) => {
                      const preset = BUILTIN_PRESETS_LIBRARY[presetName];
                      const isAlreadyInStore = !!charts[presetName];
                      const rCount = preset?.rows || (preset?.data ? preset.data.length : 500);
                      const cCount = preset?.cols || 7;

                      return (
                        <div key={presetName} className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 shadow">
                          <div>
                            <div className="font-black text-amber-400 text-xs uppercase flex items-center gap-1.5 flex-wrap">
                              <span>{getChartDisplayName(presetName, preset)}</span>
                              <span
                                className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border ${
                                  preset?.chartType === 'pana'
                                    ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                                    : 'bg-blue-500/15 border-blue-400/40 text-blue-300'
                                }`}
                              >
                                {preset?.chartType === 'pana' ? 'PANA' : 'JODI'}
                              </span>
                              <span className="bg-sky-500/15 text-sky-300 border border-sky-400/35 text-[9px] font-bold px-1.5 py-0.5 rounded">
                                CORE
                              </span>
                              {isAlreadyInStore && (
                                <span className="bg-emerald-500/20 text-emerald-400 text-[9px] font-bold px-1.5 py-0.5 rounded border border-emerald-500/30">
                                  Active in Store
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">{rCount} Rows × {cCount} Cols (Auto-Synced Preset)</div>
                          </div>

                          <button
                            onClick={() => {
                              importPresetChart(presetName);
                              setAdminMsg(`✅ Loaded latest up-to-date "${presetName}" (${rCount} Rows × ${cCount} Cols) into your store!`);
                            }}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black px-3 py-1.5 rounded-lg flex items-center gap-1 shadow active:scale-95 transition shrink-0"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{isAlreadyInStore ? 'Reset to Latest' : 'Clone Latest'}</span>
                          </button>
                        </div>
                      );
                    })}

                    {visibleExtraPresets.map((item) => {
                      const isAlreadyInStore = !!charts[item.key];
                      const isLoadingThis = presetBusyKey === item.key;

                      return (
                        <div key={item.key} className="bg-slate-950 border border-slate-800 hover:border-sky-500/40 rounded-xl p-3 flex items-center justify-between gap-2 shadow transition-colors">
                          <div className="min-w-0">
                            <div className="font-black text-sky-300 text-xs uppercase flex items-center gap-1.5 flex-wrap">
                              <span>{item.displayName}</span>
                              <span className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded border bg-emerald-500/15 border-emerald-400/40 text-emerald-300">
                                {item.passBadge}
                              </span>
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border bg-slate-800 border-slate-700 text-slate-300">
                                {item.group}
                              </span>
                              {isAlreadyInStore && (
                                <span className="bg-emerald-500/20 text-emerald-400 text-[9px] font-bold px-1.5 py-0.5 rounded border border-emerald-500/30">
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono truncate">
                              {item.rows} Rows × {item.cols} Cols • {item.time}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={Boolean(presetBusyKey)}
                            onClick={async () => {
                              setPresetBusyKey(item.key);
                              try {
                                const r = await importExtraPresetChart(item.key);
                                if (r.ok) {
                                  setAdminMsg(`✅ Added "${r.name}" (${r.rows} × ${r.cols}) to your store!`);
                                } else {
                                  setAdminMsg(`⚠️ ${r.error || 'Could not add chart.'}`);
                                }
                              } finally {
                                setPresetBusyKey(null);
                              }
                            }}
                            className="bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-black px-3 py-1.5 rounded-lg flex items-center gap-1 shadow active:scale-95 transition shrink-0 disabled:opacity-60"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isLoadingThis ? 'Loading...' : isAlreadyInStore ? 'Update Latest' : 'Add to Store'}</span>
                          </button>
                        </div>
                      );
                    })}

                    {visibleCorePresets.length === 0 && visibleExtraPresets.length === 0 && (
                      <div className="text-center py-8 text-xs text-slate-500">
                        No matching preset charts found.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: RECENTLY DELETED CHARTS TRASH BIN */}
              {activeAdminTab === 'trash' && (
                <div className="space-y-3">
                  <div className="bg-slate-950 p-3 border border-slate-800 rounded-xl text-xs font-bold text-slate-300 flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-black text-red-400 uppercase tracking-wider mb-0.5 flex items-center gap-1.5">
                        <RefreshCw className="w-4 h-4 text-red-400" /> Recently Deleted Charts Trash Bin
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Restore any chart you created or deleted previously with all data intact.
                      </p>
                    </div>
                    <span className="bg-red-950 text-red-300 font-mono font-bold text-xs px-2.5 py-1 rounded-lg border border-red-800">
                      {deletedKeys.length} Items
                    </span>
                  </div>

                  {deletedKeys.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs bg-slate-950/60 rounded-xl border border-slate-800/80">
                      Trash bin is empty. Deleted charts will appear here for 1-click restore.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto p-1">
                      {deletedKeys.map((deletedName) => {
                        const item = recentlyDeleted[deletedName];
                        const latestPreset = BUILTIN_PRESETS_LIBRARY[deletedName];
                        const rCount = latestPreset?.rows || (latestPreset?.data ? latestPreset.data.length : (item?.rows || (item?.data ? item.data.length : 500)));
                        const cCount = latestPreset?.cols || item?.cols || 7;

                        return (
                          <div key={deletedName} className="bg-slate-950 border border-red-900/60 rounded-xl p-3 flex items-center justify-between gap-2 shadow">
                            <div>
                              <div className="font-black text-amber-400 text-xs uppercase flex items-center gap-1.5 flex-wrap">
                                <span>{getChartDisplayName(deletedName, item)}</span>
                                <span
                                  className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded border ${
                                    item?.chartType === 'pana'
                                      ? 'bg-purple-500/20 border-purple-400/50 text-purple-300'
                                      : 'bg-blue-500/15 border-blue-400/40 text-blue-300'
                                  }`}
                                >
                                  {item?.chartType === 'pana' ? 'PANA' : 'JODI'}
                                </span>
                                {latestPreset && (
                                  <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">
                                    Latest Preset
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                Deleted: {item?.deletedAt ? new Date(item.deletedAt).toLocaleString() : 'Recently'} ({rCount} × {cCount}{latestPreset ? ' clean' : ''})
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => {
                                  const displayLabel = getChartDisplayName(deletedName, item);
                                  restoreDeletedChart(deletedName);
                                  setAdminMsg(
                                    latestPreset
                                      ? `✅ Restored latest up-to-date "${displayLabel}" preset (${rCount} × ${cCount}) to your store!`
                                      : `✅ Restored "${displayLabel}"${item?.chartType === 'pana' ? ' (PANA)' : ''} chart to your store!`
                                  );
                                }}
                                className="bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-black px-3 py-1.5 rounded-lg flex items-center gap-1 shadow active:scale-95 transition"
                              >
                                <RefreshCw className="w-3.5 h-3.5" /> Restore
                              </button>
                              <button
                                onClick={() => {
                                  const displayLabel = getChartDisplayName(deletedName, item);
                                  permanentDeleteFromTrash(deletedName);
                                  setAdminMsg(`🗑️ Permanently removed "${displayLabel}"${item?.chartType === 'pana' ? ' (PANA)' : ''} from trash.`);
                                }}
                                className="bg-red-950 hover:bg-red-900 text-red-400 text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-red-800 transition"
                                title="Permanent Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: BACKUP & RESTORE JSON */}
              {activeAdminTab === 'backup' && (
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-4">
                  <div>
                    <h4 className="text-xs font-black text-emerald-400 uppercase tracking-wider mb-1">Mobile &amp; Multi-Device Sync Link</h4>
                    <p className="text-[11px] text-slate-400 mb-2">Generate a 1-click share link to immediately sync all published charts on any mobile phone or browser.</p>
                    <button
                      onClick={handleCopyShareLink}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-black px-4 py-2 rounded-xl text-xs flex items-center gap-2 shadow active:scale-95 transition"
                    >
                      <Share2 className="w-4 h-4" /> 📋 Copy 1-Click Mobile Share Link
                    </button>
                  </div>

                  <hr className="border-slate-800" />

                  <div>
                    <h4 className="text-xs font-black text-amber-400 uppercase tracking-wider mb-1">Export Chart Repository</h4>
                    <p className="text-[11px] text-slate-400 mb-2">Download all active Jodi &amp; Pana charts plus your Trash bin as a single JSON backup file.</p>
                    <div className="flex flex-wrap gap-1.5 mb-2.5 text-[10px] font-mono">
                      <span className="bg-blue-500/15 border border-blue-400/40 text-blue-300 px-2 py-0.5 rounded-lg font-bold">Active Jodi: {jodiChartCount}</span>
                      <span className="bg-purple-500/20 border border-purple-400/50 text-purple-300 px-2 py-0.5 rounded-lg font-bold">Active Pana: {panaChartCount}</span>
                      <span className="bg-amber-500/15 border border-amber-500/40 text-amber-300 px-2 py-0.5 rounded-lg font-bold">In Trash: {deletedKeys.length}</span>
                    </div>
                    <button
                      onClick={handleExportBackup}
                      className="bg-blue-600 hover:bg-blue-500 text-white font-black px-4 py-2 rounded-xl text-xs flex items-center gap-2 shadow active:scale-95 transition"
                    >
                      <Download className="w-4 h-4" /> Download JSON Backup File
                    </button>
                  </div>

                  <hr className="border-slate-800" />

                  <div>
                    <h4 className="text-xs font-black text-purple-400 uppercase tracking-wider mb-1">Import JSON Backup</h4>
                    <p className="text-[11px] text-slate-400 mb-2">Upload a previously saved JSON chart backup file to restore charts.</p>
                    <label className="inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-500 text-white font-black px-4 py-2 rounded-xl text-xs cursor-pointer shadow active:scale-95 transition">
                      <Upload className="w-4 h-4" /> Select Backup JSON File
                      <input type="file" accept=".json" onChange={handleImportBackupFile} className="hidden" />
                    </label>
                  </div>

                  <hr className="border-slate-800" />

                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 className="text-xs font-black text-sky-400 uppercase tracking-wider mb-0.5">
                        App Version v{JWALA_APP_VERSION}
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Update directly inside the app — no uninstall needed.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={otaBusy}
                      onClick={handleManualUpdateCheck}
                      className="bg-sky-600 hover:bg-sky-500 text-white font-black px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow active:scale-95 transition disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${otaBusy ? 'animate-spin' : ''}`} />
                      <span>
                        {otaBusy
                          ? (otaProgress !== null ? `Updating ${otaProgress}%` : 'Checking...')
                          : 'Check for Update'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

            </div>

        </div>

      </div>
    </div>
  );
};
