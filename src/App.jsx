import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ChartProvider, useChart } from './context/ChartContext';
import { Navbar } from './components/Navbar';
import { ChartEditor } from './components/ChartEditor';
import { ChartStore } from './components/ChartStore';
import { AILearningEngine } from './components/AILearningEngine';
import { PredictorEngine } from './components/PredictorEngine';
import { ChartFinder } from './components/ChartFinder';
import { AdminModal } from './components/AdminModal';
import { JwalaDeviceAdminModal } from './components/JwalaDeviceAdminModal';
import { JwalaBlockedScreen } from './components/JwalaBlockedScreen';
import {
  getOrCreateDeviceId,
  getCachedBlockedState,
  sendDeviceHeartbeat
} from './utils/jwalaDeviceControl';
import { Table, Archive, Brain, Zap, Search, AlertTriangle, RefreshCw } from 'lucide-react';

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
              className="jwala-press w-full flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:opacity-90 text-slate-950 px-5 py-3 rounded-xl font-black text-sm shadow-xl"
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

const BottomNav = () => {
  const { activeTab, setActiveTab } = useChart();
  const navItems = [
    { id: 'editor', label: 'Chart', icon: Table },
    { id: 'store', label: 'Store', icon: Archive },
    { id: 'ai', label: 'AI', icon: Brain },
    { id: 'predict', label: 'Predict', icon: Zap },
    { id: 'finder', label: 'Find', icon: Search },
  ];
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 flex justify-center px-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pointer-events-none">
      <div className="pointer-events-auto flex justify-around items-center w-full max-w-xl bg-slate-950/92 border border-slate-800/90 rounded-2xl backdrop-blur-md py-1.5 px-1.5 shadow-2xl shadow-sky-950/50">
        {navItems.map(({ id, label, icon: Icon }) => {
          const active =
            activeTab === id ||
            (id === 'ai' && activeTab === 'ai-trainer') ||
            (id === 'predict' && activeTab === 'predictor') ||
            (id === 'finder' && activeTab === 'chart-finder');
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`jwala-press relative flex flex-col items-center gap-0.5 px-3 sm:px-4 py-1.5 rounded-xl border transition-all ${
                active
                  ? 'bg-gradient-to-t from-sky-500/25 via-cyan-500/15 to-amber-400/10 border-sky-400/35 text-sky-200 shadow-sm shadow-sky-500/20'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              <Icon
                className={`w-5 h-5 transition-transform duration-200 ${
                  active ? 'text-sky-300 -translate-y-0.5 scale-105' : 'text-slate-500'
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
                className={`w-3.5 h-0.5 rounded-full mt-0.5 transition-all duration-200 ${
                  active ? 'bg-gradient-to-r from-sky-400 to-amber-300 opacity-100 scale-x-100' : 'opacity-0 scale-x-0'
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

const MainContent = () => {
  const { activeTab } = useChart();

  const isEditor = activeTab === 'editor' || !activeTab;
  const isStore = activeTab === 'store';
  const isAI = activeTab === 'ai' || activeTab === 'ai-trainer';
  const isPredict = activeTab === 'predict' || activeTab === 'predictor';
  const isFinder = activeTab === 'finder' || activeTab === 'chart-finder';

  return (
    <main className="pb-24 min-h-[85vh]">
      <div className={isEditor ? 'block jwala-tab-enter' : 'hidden'}>
        <ChartEditor isActive={isEditor} />
      </div>
      {isStore && (
        <div key="store" className="p-2 sm:p-4 jwala-tab-enter">
          <ChartStore />
        </div>
      )}
      {isAI && (
        <div key="ai" className="p-2 sm:p-4 jwala-tab-enter">
          <AILearningEngine />
        </div>
      )}
      {isPredict && (
        <div key="predict" className="p-2 sm:p-4 jwala-tab-enter">
          <PredictorEngine isActive={isPredict} />
        </div>
      )}
      {isFinder && (
        <div key="finder" className="p-2 sm:p-4 jwala-tab-enter">
          <ChartFinder />
        </div>
      )}
    </main>
  );
};

export function App() {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [showDeviceAdmin, setShowDeviceAdmin] = useState(false);
  const [isDeviceBlocked, setIsDeviceBlocked] = useState(() => getCachedBlockedState());

  const runHeartbeat = useCallback(async ({ isLaunch = false } = {}) => {
    const res = await sendDeviceHeartbeat({ isLaunch });
    setIsDeviceBlocked(Boolean(res.isBlocked));
  }, []);

  useEffect(() => {
    runHeartbeat({ isLaunch: true });

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        runHeartbeat({ isLaunch: false });
      }
    }, 45000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runHeartbeat({ isLaunch: false });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runHeartbeat]);

  const handleCloseDeviceAdmin = useCallback(() => {
    setShowDeviceAdmin(false);
    runHeartbeat({ isLaunch: false });
  }, [runHeartbeat]);

  return (
    <ErrorBoundary>
      <ChartProvider>
        <div className="min-h-screen text-slate-100 font-poppins selection:bg-sky-500 selection:text-slate-950">
          {isDeviceBlocked ? (
            <JwalaBlockedScreen
              deviceId={deviceId}
              onCheckAgain={() => runHeartbeat({ isLaunch: false })}
              onOpenDeviceAdmin={() => setShowDeviceAdmin(true)}
            />
          ) : (
            <>
              <Navbar onOpenDeviceAdmin={() => setShowDeviceAdmin(true)} />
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
