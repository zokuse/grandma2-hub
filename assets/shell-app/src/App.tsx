import React, { useState, useEffect, useRef } from 'react';
import './index.css';

type ToolItem = {
  id: string;
  label?: string;
  url?: string;
  icon?: React.ReactNode;
  isDivider?: boolean;
  isSpacer?: boolean;
  isHeader?: boolean;
};

const TOOLS: ToolItem[] = [
  { id: 'home', label: 'Home', url: '../../home-app/dist/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg> },
  { id: 'header-1', isHeader: true, label: 'SHOW DATA' },
  { id: 'cloner', label: 'Value Copier', url: '../../cloner/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg> },
  { id: 'patch', label: 'Patch List', url: '../../patch/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3h18v18H3z"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/></svg> },
  { id: 'timecode', label: 'Timecode Creator', url: '../../timecode/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> },
  { id: 'header-2', isHeader: true, label: '3D WORKFLOW' },
  { id: 'xyz', label: 'XYZ Injector', url: '../../xyz/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="16" x2="8" y2="4"></line><polyline points="5 7 8 4 11 7"></polyline><line x1="8" y1="16" x2="20" y2="16"></line><polyline points="17 13 20 16 17 19"></polyline><line x1="8" y1="16" x2="3" y2="21"></line><polyline points="3 17 3 21 7 21"></polyline></svg> },
  { id: 'gltf', label: 'glTF Unpacker', url: '../../gltf/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg> },
  { id: 'png-extrude', label: 'PNG Extruder', url: '../../png-extrude/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg> },
  { id: 'header-3', isHeader: true, label: 'MONITORING' },
  { id: 'dmx', label: 'DMX Viewer', url: '../../dmx/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="3" y1="15" x2="21" y2="15"></line><line x1="9" y1="3" x2="9" y2="21"></line><line x1="15" y1="3" x2="15" y2="21"></line></svg> },
  { id: 'artnet', label: 'Art-Net Viewer', url: '../../artnet/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="2"/><path d="M4.93 19.07a10 10 0 0 1 0-14.14"/><path d="M7.76 16.24a6 6 0 0 1 0-8.49"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg> },
  { id: 'spacer-1', isSpacer: true },
  { id: 'settings', label: 'Settings', url: '../../settings-app/dist/index.html', icon: <svg viewBox="0 0 24 24" fill="none" stroke="#e0e0e0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg> }
];



function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [expanded, setExpanded] = useState(false);
  const [loadedTabs, setLoadedTabs] = useState<Set<string>>(new Set(['home']));
  const [updateInfo, setUpdateInfo] = useState<{ version: string } | null>(null);
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [updateReady, setUpdateReady] = useState<{ version: string } | null>(null);
  const sidebarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if ((window as any).shellAPI) {
      (window as any).shellAPI.onSwitchTabRequest((tabId: string) => {
        setActiveTab(tabId);
        setLoadedTabs(prev => new Set(prev).add(tabId));
      });
    }

    // Listen for update events from the auto-updater
    if ((window as any).electronUpdater) {
      (window as any).electronUpdater.onUpdateAvailable((info: { version: string }) => {
        setUpdateInfo(info);
        setDownloadPercent(0);
      });
      (window as any).electronUpdater.onDownloadProgress((info: { percent: number }) => {
        setDownloadPercent(info.percent);
      });
      (window as any).electronUpdater.onUpdateReady((info: { version: string }) => {
        setUpdateInfo(info);
        setDownloadPercent(100);
        setUpdateReady(info);
      });
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    
    const handleMessage = (e: MessageEvent) => {
      // Validate that the message actually came from one of our mounted tool iframes
      const isFromKnownTool = TOOLS.some(t => {
        const frame = document.getElementById(`frame-${t.id}`) as HTMLIFrameElement;
        return frame && frame.contentWindow === e.source;
      });

      if (isFromKnownTool && e.data?.type === 'iframe-click') {
        setExpanded(false);
      }
    };

    document.addEventListener('click', handleClickOutside);
    window.addEventListener('message', handleMessage);
    
    return () => {
      document.removeEventListener('click', handleClickOutside);
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const handleSidebarClick = (e: React.MouseEvent) => {
    // If clicking background of sidebar (not a button), toggle expanded state
    if (!(e.target as HTMLElement).closest('.nav-btn')) {
      setExpanded(!expanded);
    }
  };

  return (
    <>
      <div className="titlebar">
        <div className="titlebar-left">
          <img src="../../icon.ico" className="titlebar-icon-img" alt="App Icon" />
          <span className="titlebar-title">MA2 Hub{activeTab !== 'home' ? ` — ${TOOLS.find(t => t.id === activeTab)?.label || ''}` : ''}</span>
        </div>
        <div className="window-controls">
          <button onClick={() => (window as any).electronWindow?.minimize()} title="Minimize">
            <svg viewBox="0 0 10 1"><rect width="10" height="1" fill="currentColor"/></svg>
          </button>
          <button onClick={() => (window as any).electronWindow?.maximize()} title="Maximize">
            <svg viewBox="0 0 10 10"><rect width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1"/></svg>
          </button>
          <button className="close" onClick={() => (window as any).electronWindow?.close()} title="Close">
            <svg viewBox="0 0 10 10"><path d="M 0,0 L 10,10 M 10,0 L 0,10" stroke="currentColor" strokeWidth="1.2"/></svg>
          </button>
        </div>
      </div>
      
      <div 
        id="sidebar" 
        ref={sidebarRef}
        className={expanded ? 'expanded' : ''} 
        onClick={handleSidebarClick}
      >
        {TOOLS.map((tool) => {
          if (tool.isDivider) return <div key={tool.id} className="divider" />;
          if (tool.isSpacer) return <div key={tool.id} className="spacer" />;
          if (tool.isHeader) {
            return (
              <div key={tool.id} className="sidebar-group-header" title={tool.label}>
                <span className="sidebar-group-title">{tool.label}</span>
                <div className="sidebar-group-line" />
              </div>
            );
          }
          return (
            <button
              key={tool.id}
              className={`nav-btn ${activeTab === tool.id ? 'active' : ''}`}
              title={tool.label}
              onClick={() => {
                setActiveTab(tool.id!);
                setLoadedTabs(prev => new Set(prev).add(tool.id!));
                setExpanded(false);
              }}
            >
              <div className="nav-icon">{tool.icon}</div>
              <span className="nav-label">{tool.label}</span>
            </button>
          );
        })}

        {/* Version Badge — always visible at bottom of sidebar */}
        <div className="version-badge">
          <span className="version-text">v{(window as any).appVersion || 'Unknown'}</span>
        </div>
      </div>

      {/* Update Banner — progressive: downloading → ready */}
      {updateInfo && (
        <div className={`update-banner ${updateReady ? 'update-banner--ready' : 'update-banner--downloading'}`} role="alert">
          <div className="update-banner__inner">

            {/* Icon */}
            {updateReady ? (
              <svg className="update-banner__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
            ) : (
              <svg className="update-banner__icon update-banner__icon--spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
            )}

            {/* Text + progress */}
            <div className="update-banner__body">
              <span className="update-banner__text">
                {updateReady
                  ? <><strong>v{updateInfo.version}</strong> ready to install</>  
                  : <>Downloading <strong>v{updateInfo.version}</strong>&hellip;</>}
              </span>
              {!updateReady && downloadPercent !== null && (
                <div className="update-banner__progress-track">
                  <div
                    className="update-banner__progress-fill"
                    style={{ width: `${downloadPercent}%` }}
                  />
                </div>
              )}
            </div>

            {/* Percent label during download */}
            {!updateReady && downloadPercent !== null && (
              <span className="update-banner__percent">{downloadPercent}%</span>
            )}

            {/* Restart button when ready */}
            {updateReady && (
              <button
                id="btn-restart-update"
                className="update-banner__btn"
                onClick={() => (window as any).electronUpdater?.restartAndInstall()}
              >
                Restart &amp; Update
              </button>
            )}

            {/* Dismiss — only when ready (during download, let it run) */}
            {updateReady && (
              <button
                id="btn-dismiss-update"
                className="update-banner__dismiss"
                onClick={() => { setUpdateReady(null); setUpdateInfo(null); }}
                aria-label="Dismiss update notification"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}

      <div id="content">
        {TOOLS.filter(t => !t.isDivider && !t.isSpacer).map((tool) => (
          loadedTabs.has(tool.id!) ? (
            <iframe
              key={tool.id}
              id={`frame-${tool.id}`}
              src={tool.url}
              title={tool.label}
              style={{ display: activeTab === tool.id ? 'block' : 'none' }}
            />
          ) : null
        ))}
      </div>
    </>
  );
}

export default App;
