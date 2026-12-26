import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ChartProvider, useActiveTab } from './context/ChartContext';
import { Navbar } from './components/Navbar';
import { ChartEditor } from './components/ChartEditor';
import { ChartStore } from './components/ChartStore';
import { AILearningEngine } from './components/AILearningEngine';
import { PredictorEngine } from './components/PredictorEngine';
import { ChartFinder } from './components/ChartFinder';
import { AdminModal } from './components/AdminModal';
import { JwalaDeviceAdminModal } from './components/JwalaDeviceAdminModal';
import { JwalaBlockedScreen } from './components/JwalaBlockedScreen';
import { JwalaLaunchIntro } from './components/JwalaLaunchIntro';
import { JwalaMpinScreen } from './components/JwalaMpinScreen';
import {
  getOrCreateDeviceId,
  getCachedBlockedState,
  sendDeviceHeartbeat
} from './utils/jwalaDeviceControl';
import {
  notifyNativeAppReady,
  checkForAppUpdate,
  applyAppUpdate
} from './utils/jwalaUpdater';
import { Table, Archive, Brain, Zap, Search, AlertTriangle, RefreshCw, Download, X } from 'lucide-react';

// Memoized heavy tab screens so tab switching triggers zero unnecessary re-renders
const MemoChartEditor = React.memo(ChartEditor);
const MemoChartStore = React.memo(ChartStore);
const MemoAILearningEngine = React.memo(AILearningEngine);
const MemoPredictorEngine = React.memo(PredictorEngine);
const MemoChartFinder = React.memo(ChartFinder);

function normalizeTabId(tab) {
  if (!tab || tab === 'editor') return 'editor';
  if (tab === 'store') return 'store';
  if (tab === 'ai' || tab === 'ai-trainer') return 'ai';
  if (tab === 'predict' || tab === 'predictor') return 'predict';
  if (tab === 'finder' || tab === 'chart-finder') return 'finder';
  return 'store';
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Uncaught React Error:", error, errorInfo);
  }

  handleResetState = () => {
    try {
      localStorage.removeItem('chartHistory');
      localStorage.removeItem('userStoreCharts_v3');
    } catch (e) {}
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 text-center font-poppins">
          <div className="bg-red-950/80 border-2 border-red-600 rounded-3xl p-6 max-w-md shadow-2xl space-y-4">
            <AlertTriangle className="w-12 h-12 text-red-400 mx-auto animate-bounce" />
            <h2 className="text-xl font-black text-red-300">App Encountered an Issue</h2>
            <p className="text-xs text-slate-300 font-mono bg-slate-900 p-3 rounded-xl text-left overflow-auto max-h-28">
              {this.state.error ? this.state.error.toString() : 'Unknown render error'}
            </p>
            <button
              onClick={this.handleResetState}
              className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:opacity-90 text-slate-950 px-5 py-3 rounded-xl font-black text-sm shadow-xl active:scale-95 transition-transform duration-75"
            >
              <RefreshCw className="w-4 h-4" /> Reset Storage & Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const BottomNav = React.memo(() => {
  const { activeTab, setActiveTab } = useActiveTab();
  const currentTab = normalizeTabId(activeTab);
  const navItems = [
    { id: 'editor', label: 'Chart', icon: Table },
    { id: 'store', label: 'Store', icon: Archive },
    { id: 'ai', label: 'AI', icon: Brain },
    { id: 'predict', label: 'Predict', icon: Zap },
    { id: 'finder', label: 'Find', icon: Search },
  ];
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 flex justify-center px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pointer-events-none">
      <div className="pointer-events-auto flex justify-around items-center w-full max-w-xl bg-slate-950/95 border border-slate-800/90 rounded-2xl py-1.5 px-1.5 shadow-2xl shadow-black/70">
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = currentTab === id;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex flex-col items-center gap-0.5 px-3 sm:px-4 py-1.5 rounded-xl border active:scale-95 transition-transform duration-75 ${
                active
                  ? 'bg-gradient-to-t from-sky-500/25 via-cyan-500/15 to-amber-400/10 border-sky-400/35 text-sky-200'
                  : 'border-transparent text-slate-500'
              }`}
            >
              <Icon
                className={`w-5 h-5 ${
                  active ? 'text-sky-300' : 'text-slate-500'
                }`}
              />
              <span
                className={`text-[10px] font-bold leading-none ${
                  active ? 'text-amber-200' : 'text-slate-500'
                }`}
              >
                {label}
              </span>
              <span
                className={`w-3.5 h-0.5 rounded-full mt-0.5 ${
                  active ? 'bg-gradient-to-r from-sky-400 to-amber-300 opacity-100' : 'opacity-0'
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
});

const MainContent = React.memo(() => {
  const { activeTab } = useActiveTab();
  const currentTab = normalizeTabId(activeTab);

  // Lazy-mount each tab ONLY on first visit, then keep it alive hidden for instant 0ms switching!
  const [visitedTabs, setVisitedTabs] = useState(() => ({ [currentTab]: true }));

  useEffect(() => {
    setVisitedTabs((prev) => (prev[currentTab] ? prev : { ...prev, [currentTab]: true }));
  }, [currentTab]);

  const isEditor = currentTab === 'editor';
  const isStore = currentTab === 'store';
  const isAI = currentTab === 'ai';
  const isPredict = currentTab === 'predict';
  const isFinder = currentTab === 'finder';

  return (
    <main className="pb-24 min-h-[85vh]">
      {(visitedTabs.editor || isEditor) && (
        <div className={isEditor ? 'block' : 'hidden'}>
          <MemoChartEditor />
        </div>
      )}
      {(visitedTabs.store || isStore) && (
        <div className={isStore ? 'block p-2 sm:p-4' : 'hidden'}>
          <MemoChartStore />
        </div>
      )}
      {(visitedTabs.ai || isAI) && (
        <div className={isAI ? 'block p-2 sm:p-4' : 'hidden'}>
          <MemoAILearningEngine />
        </div>
      )}
      {(visitedTabs.predict || isPredict) && (
        <div className={isPredict ? 'block p-2 sm:p-4' : 'hidden'}>
          <MemoPredictorEngine isActive={isPredict} />
        </div>
      )}
      {(visitedTabs.finder || isFinder) && (
        <div className={isFinder ? 'block p-2 sm:p-4' : 'hidden'}>
          <MemoChartFinder />
        </div>
      )}
    </main>
  );
});

const UpdateBanner = ({ updateInfo, onDismiss }) => {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState(null);
  const [errMsg, setErrMsg] = useState('');

  if (!updateInfo) return null;

  const handleUpdate = async () => {
    if (installing) return;
    setInstalling(true);
    setErrMsg('');
    setProgress(0);
    const res = await applyAppUpdate(updateInfo, (pct) => setProgress(pct));
    if (!res.ok) {
      setInstalling(false);
      setProgress(null);
      setErrMsg(res.error || 'Update failed.');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-2 pt-2">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-sky-400/45 bg-gradient-to-r from-sky-950/95 via-slate-900/95 to-indigo-950/95 px-3 py-2 shadow-lg">
        <div className="min-w-0">
          <div className="text-xs font-black text-sky-200 truncate">
            New Update v{updateInfo.latestVersion} Ready
          </div>
          <div className="text-[10px] break-words">
            {errMsg ? (
              <span className="text-rose-300 font-bold">{errMsg}</span>
            ) : (
              <span className="text-slate-300">
                {installing
                  ? progress === 100
                    ? 'Applying update & restarting...'
                    : 'Downloading & installing...'
                  : 'Tap to update without deleting the app'}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={installing}
            onClick={handleUpdate}
            className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950 px-3 py-1.5 text-[11px] font-black active:scale-95 transition-transform duration-75 disabled:opacity-70"
          >
            {installing ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>{progress !== null ? `${progress}%` : '...'}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Update Now</span>
              </>
            )}
          </button>
          {!installing && (
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 text-slate-400 hover:text-white rounded-lg"
              aria-label="Dismiss update"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// Bridges Android hardware/gesture Back button (popstate) to in-app navigation history
const HardwareBackListener = ({ enabled }) => {
  const { goBack } = useActiveTab();
  useEffect(() => {
    if (!enabled) return;
    const onPopState = () => {
      goBack();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [enabled, goBack]);
  return null;
};

export function App() {
  const [deviceId, setDeviceId] = useState(() => getOrCreateDeviceId());
  const [showIntro, setShowIntro] = useState(true);
  const [isMpinUnlocked, setIsMpinUnlocked] = useState(false);
  const unlockedMpinVersionRef = useRef(null);
  const lastOtaCheckRef = useRef(0);
  const [showDeviceAdmin, setShowDeviceAdmin] = useState(false);
  const [isDeviceBlocked, setIsDeviceBlocked] = useState(() => getCachedBlockedState());
  const [updateInfo, setUpdateInfo] = useState(null);

  const runHeartbeat = useCallback(async ({ isLaunch = false } = {}) => {
    const res = await sendDeviceHeartbeat({ isLaunch });
    if (res.deviceId) setDeviceId(res.deviceId);
    setIsDeviceBlocked(Boolean(res.isBlocked));
    // If Admin changed the shared mPIN from another phone, re-lock on next heartbeat
    if (
      res.mpinVersion &&
      unlockedMpinVersionRef.current !== null &&
      res.mpinVersion !== unlockedMpinVersionRef.current
    ) {
      unlockedMpinVersionRef.current = null;
      setIsMpinUnlocked(false);
    }
  }, []);

  useEffect(() => {
    // 1. Tell native CapacitorUpdater the current bundle booted fine (prevents auto-rollback)
    notifyNativeAppReady();

    // 2. Check for live in-app updates silently on launch and foreground resume (throttled 60s)
    let cancelled = false;
    const runOtaCheck = () => {
      const now = Date.now();
      if (now - lastOtaCheckRef.current < 60000) return;
      lastOtaCheckRef.current = now;
      checkForAppUpdate().then((res) => {
        if (!cancelled && res && res.ok && res.hasUpdate) {
          setUpdateInfo(res);
        }
      });
    };
    runOtaCheck();

    // 3. Device presence heartbeat
    runHeartbeat({ isLaunch: true });

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        runHeartbeat({ isLaunch: false });
      }
    }, 45000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runHeartbeat({ isLaunch: false });
        runOtaCheck();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runHeartbeat]);

  const handleCloseDeviceAdmin = useCallback(() => {
    setShowDeviceAdmin(false);
    runHeartbeat({ isLaunch: false });
  }, [runHeartbeat]);

  const handleMpinUnlocked = useCallback((ver) => {
    unlockedMpinVersionRef.current = ver || 1;
    setIsMpinUnlocked(true);
  }, []);

  return (
    <ErrorBoundary>
      <ChartProvider>
        <div className="min-h-screen text-slate-100 font-poppins selection:bg-sky-500 selection:text-slate-950">
          {showIntro ? (
            <JwalaLaunchIntro onDone={() => setShowIntro(false)} />
          ) : isDeviceBlocked ? (
            <JwalaBlockedScreen
              deviceId={deviceId}
              onCheckAgain={() => runHeartbeat({ isLaunch: false })}
              onOpenDeviceAdmin={() => setShowDeviceAdmin(true)}
            />
          ) : !isMpinUnlocked ? (
            <JwalaMpinScreen
              onUnlocked={handleMpinUnlocked}
              onOpenDeviceAdmin={() => setShowDeviceAdmin(true)}
            />
          ) : (
            <>
              <HardwareBackListener enabled={true} />
              <Navbar onOpenDeviceAdmin={() => setShowDeviceAdmin(true)} />
              <UpdateBanner updateInfo={updateInfo} onDismiss={() => setUpdateInfo(null)} />
              <MainContent />
              <BottomNav />
              <AdminModal />
            </>
          )}
          <JwalaDeviceAdminModal
            isOpen={showDeviceAdmin}
            onClose={handleCloseDeviceAdmin}
            onStatusChanged={() => runHeartbeat({ isLaunch: false })}
          />
        </div>
      </ChartProvider>
    </ErrorBoundary>
  );
}

export default App;
