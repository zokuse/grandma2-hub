const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const log = require('electron-log');

// Enable crash logging
Object.assign(console, log.functions);
log.errorHandler.startCatching();

// ─── Single Instance Lock ──────────────────────────────────────────────────
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });
}
// ──────────────────────────────────────────────────────────────────────────

let mainWindow = null;
let splashWindow = null;

function createSplashWindow() {
    splashWindow = new BrowserWindow({
        width: 720,
        height: 270,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        icon: path.join(__dirname, 'assets', 'icon.ico')
    });
    splashWindow.loadFile(path.join(__dirname, 'assets', 'splash.html'), { query: { version: app.getVersion() } });
    splashWindow.on('closed', () => {
        splashWindow = null;
    });
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1800,
        height: 950,
        minWidth: 1024,
        minHeight: 640,
        title: 'MA2 Hub',
        backgroundColor: '#0f0f0f',
        icon: path.join(__dirname, 'assets', 'icon.ico'),
        frame: false,
        titleBarStyle: 'hidden',
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            nodeIntegrationInSubFrames: true,
            sandbox: false
        }
    });

    // Sembunyikan menu bar bawaan Electron (File, Edit, View, Window, dll)
    mainWindow.setMenu(null);

    // Load the shell app — works in both dev and packaged (asar) contexts
    mainWindow.loadFile(path.join(__dirname, 'assets', 'shell-app', 'dist', 'index.html'));

    // mainWindow.webContents.openDevTools();

    mainWindow.once('ready-to-show', () => {
        setTimeout(() => {
            if (splashWindow) {
                splashWindow.close();
            }
            mainWindow.show();
        }, 1200); // 1.2s delay to ensure React iframes fully mount
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

app.whenReady().then(() => {
    const { registerIpcHandlers, registerArtnetHandlers } = require('./backend/ipcHandlers');
    registerIpcHandlers();
    registerArtnetHandlers();

    // ─── Security Hardening ──────────────────────────────────────────────────
    app.on('web-contents-created', (event, contents) => {
        contents.on('will-navigate', (e, url) => {
            if (!url.startsWith('file://')) {
                console.warn('[Security] Blocked navigation to:', url);
                e.preventDefault();
            }
        });
        contents.setWindowOpenHandler(({ url }) => {
            console.warn('[Security] Blocked window.open to:', url);
            return { action: 'deny' };
        });
    });

    ipcMain.on('switch-tab', (event, toolId) => {
        if (mainWindow) {
            mainWindow.webContents.send('switch-tab-request', toolId);
        }
    });

    // ─── Update Restart & Check Handlers ───────────────────────────────────
    ipcMain.on('restart-and-install', () => {
        try {
            const { autoUpdater } = require('electron-updater');
            autoUpdater.quitAndInstall();
        } catch (e) {
            console.error('[AutoUpdater] quitAndInstall failed:', e.message);
        }
    });

    ipcMain.handle('check_for_updates', async () => {
        try {
            if (!app.isPackaged) {
                return JSON.stringify({
                    success: true,
                    status: 'dev',
                    message: 'Auto-update checks only run in installed builds.'
                });
            }
            const { autoUpdater } = require('electron-updater');
            const result = await autoUpdater.checkForUpdates();
            const nextVer = result && result.updateInfo ? result.updateInfo.version : null;
            if (nextVer && nextVer !== app.getVersion()) {
                return JSON.stringify({
                    success: true,
                    status: 'available',
                    version: nextVer,
                    message: `Update v${nextVer} found — downloading...`
                });
            }
            return JSON.stringify({
                success: true,
                status: 'up-to-date',
                version: app.getVersion(),
                message: `Up to date (v${app.getVersion()})`
            });
        } catch (err) {
            return JSON.stringify({ success: false, error: err.message });
        }
    });
    
    // ─── Window Controls ──────────────────────────────────────────────────
    ipcMain.on('window-minimize', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win) win.minimize();
    });
    ipcMain.on('window-maximize', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win) {
            if (win.isMaximized()) win.restore();
            else win.maximize();
        }
    });
    ipcMain.on('window-close', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win) win.close();
    });
    // ──────────────────────────────────────────────────────────────────────

    createSplashWindow();
    createWindow();

    app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });

    // ─── Auto-Updater ──────────────────────────────────────────────────────
    try {
        const { autoUpdater } = require('electron-updater');
        const fs = require('fs');

        // Silent background check — no popups
        autoUpdater.autoDownload = true;
        autoUpdater.autoInstallOnAppQuit = true;

        let cacheRetryAttempted = false; // one retry per app session, not per error

        function clearUpdaterCache() {
            const localAppData = process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local');
            const pkg = require('./package.json');
            const cacheDirs = new Set([
                `${pkg.name}-updater`,
                `${app.name}-updater`,
                'grandma2-hub-updater'
            ]);
            for (const dirName of cacheDirs) {
                const updaterCacheDir = path.join(localAppData, dirName);
                if (fs.existsSync(updaterCacheDir)) {
                    fs.rmSync(updaterCacheDir, { recursive: true, force: true });
                    console.log(`[AutoUpdater] Cleared updater cache: ${updaterCacheDir}`);
                }
            }
        }

        autoUpdater.on('update-available', (info) => {
            console.log(`[AutoUpdater] Update available: v${info.version}`);
            if (mainWindow) {
                mainWindow.webContents.send('update-available', { version: info.version });
            }
        });

        autoUpdater.on('download-progress', (progress) => {
            const pct = Math.round(progress.percent);
            console.log(`[AutoUpdater] Downloading: ${pct}%`);
            if (mainWindow) {
                mainWindow.webContents.send('download-progress', { percent: pct });
            }
        });

        autoUpdater.on('update-downloaded', (info) => {
            console.log(`[AutoUpdater] Update downloaded: v${info.version}`);
            // Notify the renderer so the UI can show the update banner
            if (mainWindow) {
                mainWindow.webContents.send('update-ready', { version: info.version });
            }
        });

        autoUpdater.on('error', (err) => {
            console.error('[AutoUpdater] Error:', err.message);

            // Only treat this as a stale-cache problem if the error message
            // actually looks like one — checksum/blockmap corruption, missing
            // yml — not network errors, which would also nuke a good
            // in-progress download over a flaky connection for no reason.
            const looksLikeStaleCacheError = /checksum|sha512|blockmap|ENOENT.*\.yml|corrupt/i.test(err.message);

            if (looksLikeStaleCacheError && !cacheRetryAttempted) {
                cacheRetryAttempted = true;
                console.log('[AutoUpdater] Detected stale-cache-like error, clearing cache and retrying once');
                try {
                    clearUpdaterCache();
                    autoUpdater.checkForUpdates();
                } catch (cacheErr) {
                    console.error('[AutoUpdater] Cache clear failed:', cacheErr.message);
                }
            }
        });

        autoUpdater.checkForUpdates();
    } catch (e) {
        console.log('[AutoUpdater] Not available in this build:', e.message);
    }
    // ──────────────────────────────────────────────────────────────────────
});

app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
});
