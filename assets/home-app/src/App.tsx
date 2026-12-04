import { useEffect } from 'react';
import './index.css';

function App() {
  useEffect(() => {
    let checkInterval: number;
    const initBridge = () => {
      if (typeof window.qt !== 'undefined' && window.qt.webChannelTransport) {
        new window.QWebChannel(window.qt.webChannelTransport, function(channel: any) {
          window.pyBridge = channel.objects.backend;
        });
        clearInterval(checkInterval);
      }
    };
    checkInterval = window.setInterval(initBridge, 100);
    initBridge();
    return () => clearInterval(checkInterval);
  }, []);

  const switchTab = (tab: string) => {
    if (window.parent && (window.parent as any).switchTab) {
      (window.parent as any).switchTab(tab);
    }
    if ((window as any).pyBridge && (window as any).pyBridge.switch_to) {
      (window as any).pyBridge.switch_to(tab);
    }
  };

  return (
    <div className="workspace-container">
      <header className="app-header">
        <div className="header-title">
          <h1>MA2 <span>Hub</span></h1>
        </div>
        <p className="subtitle">The ultimate companion toolkit for advanced show programming and 3D visualization.</p>
      </header>

      <main className="home-sections">
        <section className="home-section">
          <div className="section-header">
            <h2 className="section-title">SHOW DATA</h2>
            <div className="section-line" />
          </div>
          <div className="grid-container">
            <div className="card" onClick={() => switchTab('cloner')}>
              <div className="card-icon" style={{ color: '#64b5f6' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              </div>
              <div className="card-content">
                <h2>Value Copier</h2>
                <p>Visually copy values using the <strong>Fixture X At Fixture Y</strong> syntax. Map source and destination fixtures directly from your layouts.</p>
              </div>
            </div>

            <div className="card" onClick={() => switchTab('patch')}>
              <div className="card-icon" style={{ color: '#81c784' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3h18v18H3z"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/></svg>
              </div>
              <div className="card-content">
                <h2>Patch List</h2>
                <p>Live sync your console's patch list. Instantly search, filter, and export your fixture configurations and DMX addresses to PDF.</p>
              </div>
            </div>

            <div className="card" onClick={() => switchTab('timecode')}>
              <div className="card-icon" style={{ color: '#4dd0e1' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
              </div>
              <div className="card-content">
                <h2>Timecode Creator</h2>
                <p>Automatically generate GrandMA2 XML timecode shows from REAPER audio project files (.rpp) with perfectly synced sequences and cues.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="home-section">
          <div className="section-header">
            <h2 className="section-title">3D WORKFLOW</h2>
            <div className="section-line" />
          </div>
          <div className="grid-container">
            <div className="card" onClick={() => switchTab('xyz')}>
              <div className="card-icon" style={{ color: '#ffb74d' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="16" x2="8" y2="4"></line><polyline points="5 7 8 4 11 7"></polyline><line x1="8" y1="16" x2="20" y2="16"></line><polyline points="17 13 20 16 17 19"></polyline><line x1="8" y1="16" x2="3" y2="21"></line><polyline points="3 17 3 21 7 21"></polyline></svg>
              </div>
              <div className="card-content">
                <h2>XYZ Injector</h2>
                <p>Inject 3D coordinates from pre-viz software (e.g. Capture) directly into your fixture patch for pixel-perfect 3D stage layouts.</p>
              </div>
            </div>

            <div className="card" onClick={() => switchTab('gltf')}>
              <div className="card-icon" style={{ color: '#ba68c8' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
              </div>
              <div className="card-content">
                <h2>glTF Unpacker</h2>
                <p>Analyze and extract metrics, wireframes, and textures from 3D stage models (.gltf/.glb) using a high-performance WebGL engine.</p>
              </div>
            </div>

            <div className="card" onClick={() => switchTab('png-extrude')}>
              <div className="card-icon" style={{ color: '#26a69a' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
              </div>
              <div className="card-content">
                <h2>PNG Extruder</h2>
                <p>Convert transparent PNG silhouettes into scaled, textured 3D plates (.obj/.glb/.stl) ready for Syncronorm Depence, Capture, Blender, or 3D printing.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="home-section">
          <div className="section-header">
            <h2 className="section-title">MONITORING</h2>
            <div className="section-line" />
          </div>
          <div className="grid-container">
            <div className="card" onClick={() => switchTab('dmx')}>
              <div className="card-icon" style={{ color: '#e57373' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="3" y1="15" x2="21" y2="15"></line><line x1="9" y1="3" x2="9" y2="21"></line><line x1="15" y1="3" x2="15" y2="21"></line></svg>
              </div>
              <div className="card-content">
                <h2>DMX Viewer</h2>
                <p>Inspect universe footprints with live Art-Net DMX levels, overlap warnings, fixture search, and drag-to-readdress straight to your MA2 console.</p>
              </div>
            </div>

            <div className="card" onClick={() => switchTab('artnet')}>
              <div className="card-icon" style={{ color: '#ffeb3b' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="2"/><path d="M4.93 19.07a10 10 0 0 1 0-14.14"/><path d="M7.76 16.24a6 6 0 0 1 0-8.49"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
              </div>
              <div className="card-content">
                <h2>Art-Net Viewer</h2>
                <p>Monitor live Art-Net network traffic with a high-framerate DMX heatmap and automatic node discovery to debug signal issues.</p>
              </div>
            </div>
          </div>
        </section>
      </main>
      
      <footer className="app-footer">
        <p>&copy; 2026 zokuse. All rights reserved.</p>
      </footer>
    </div>
  );
}

export default App;
