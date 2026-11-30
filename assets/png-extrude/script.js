import * as THREE from '../lib/three.module.js';
import { OrbitControls } from '../lib/addons/controls/OrbitControls.js';
import { RoomEnvironment } from '../lib/addons/environments/RoomEnvironment.js';
import {
    PRESETS,
    sanitizeModelStem,
    traceSilhouette,
    extrudeParts,
    exportGLB,
    exportOBJ,
    exportSTL
} from './core.js';

// Suppress harmless Windows/ANGLE WebGL shader warnings
const originalWarn = console.warn;
console.warn = function (...args) {
    if (args.length > 0 && typeof args[0] === 'string' && args[0].includes('THREE.WebGLProgram')) return;
    originalWarn.apply(console, args);
};

let pyBridge = null;
let fileIdSeq = 0;

const queue = [];
let activeId = null;

const state = {
    preset: 'stage',
    mode: 'height',          // 'height' | 'size'
    dimValue: 4.0,           // metres
    depthMm: 50,             // millimetres
    stackLayers: false,
    textured: true,
    smooth: 0.8,
    simplify: 0.0004,
    minArea: 40,
    formats: { obj: true, glb: true, stl: false },
    customOutDir: '',
    lastSourceDir: '',
    lastExportedDir: '',
    subfolderPerFile: false,
    advancedOpen: false,
    view: '3d',              // '3d' | '2d'
    showContours: true,
    showWireframe: false,
    stackPreviewAll: false
};

let isDrawerMinimized = true;
let prevQueueLen = 0;

const view2D = {
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    checkerPattern: null
};

let threeCtx = null;
let recomputeTimer = null;
let saveSettingsTimer = null;

// Expose handlers for HTML attributes
window.selectPngFiles = selectPngFiles;
window.clearQueue = clearQueue;
window.openOutputFolder = openOutputFolder;
window.exportAllModels = exportAllModels;
window.applyPreset = applyPreset;
window.resetRefinementToPreset = resetRefinementToPreset;
window.onDimensionInput = onDimensionInput;
window.onAdvancedInput = onAdvancedInput;
window.onSelectedOverrideInput = onSelectedOverrideInput;
window.onSubfolderChange = onSubfolderChange;
window.toggleAdvancedPanel = toggleAdvancedPanel;
window.setScaleMode = setScaleMode;
window.onFormatChange = onFormatChange;
window.chooseOutputFolder = chooseOutputFolder;
window.resetOutputFolder = resetOutputFolder;
window.switchWorkspaceView = switchWorkspaceView;
window.toggleContours = toggleContours;
window.fit2DView = fit2DView;
window.toggleWireframe = toggleWireframe;
window.toggleStackPreview = toggleStackPreview;
window.reset3DCamera = reset3DCamera;
window.togglePngDrawer = togglePngDrawer;

// Standard UI helpers (AGENTS.md §5)
function showLoading(msg) {
    const overlay = document.getElementById('loading-overlay');
    const textEl = document.getElementById('loading-text');
    if (textEl) textEl.textContent = msg || 'Working...';
    if (overlay) overlay.classList.add('active');
}

function hideLoading() {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) overlay.classList.remove('active');
}

function showToast(message, type = 'default', duration = 3000) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    const colors = {
        success: '#00e67660',
        error: '#ff525260',
        info: '#29b6f660',
        warning: '#ffa72660',
        default: 'rgba(255,255,255,0.1)'
    };
    toast.style.borderColor = colors[type] || colors.default;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('visible'), 10);
    setTimeout(() => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 400);
    }, duration);
}

// Bridge init pattern (AGENTS.md §5)
document.addEventListener('DOMContentLoaded', function () {
    setup2DCanvasInteractions();
    setupDragAndDrop();
    syncControlsFromState();
    updateHeaderButtons();

    const viewportEl = document.getElementById('workspace-viewport');
    if (viewportEl && typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => {
            if (state.view === '2d') draw2DCanvas();
            else resize3DViewer();
        });
        ro.observe(viewportEl);
    }

    let checkInterval;
    function initBridge() {
        if (typeof qt !== 'undefined' && qt.webChannelTransport) {
            new QWebChannel(qt.webChannelTransport, function (channel) {
                window.pyBridge = channel.objects.backend;
                pyBridge = window.pyBridge;
                loadSavedSettings();
            });
            clearInterval(checkInterval);
        }
    }
    checkInterval = setInterval(initBridge, 100);
    initBridge();
});

function loadSavedSettings() {
    if (!pyBridge || !pyBridge.get_extrude_settings) return;
    pyBridge.get_extrude_settings(function (resStr) {
        try {
            const res = JSON.parse(resStr);
            if (!res.success || !res.data) return;
            const d = res.data;
            if (d.preset && PRESETS[d.preset]) state.preset = d.preset;
            if (d.mode === 'height' || d.mode === 'size') state.mode = d.mode;
            if (typeof d.dimValue === 'number' && d.dimValue > 0) state.dimValue = d.dimValue;
            if (typeof d.depthMm === 'number' && d.depthMm > 0) state.depthMm = d.depthMm;
            state.stackLayers = state.preset === 'layers';
            if (typeof d.textured === 'boolean') state.textured = d.textured;
            if (typeof d.smooth === 'number' && d.smooth >= 0) state.smooth = d.smooth;
            if (typeof d.simplify === 'number' && d.simplify > 0) state.simplify = d.simplify;
            if (typeof d.minArea === 'number' && d.minArea >= 1) state.minArea = d.minArea;
            if (d.formats && typeof d.formats === 'object') {
                state.formats = {
                    obj: Boolean(d.formats.obj),
                    glb: Boolean(d.formats.glb),
                    stl: Boolean(d.formats.stl)
                };
                if (!state.formats.obj && !state.formats.glb && !state.formats.stl) {
                    state.formats.obj = true;
                }
            }
            if (typeof d.customOutDir === 'string') state.customOutDir = d.customOutDir;
            if (typeof d.lastSourceDir === 'string') state.lastSourceDir = d.lastSourceDir;
            if (typeof d.subfolderPerFile === 'boolean') state.subfolderPerFile = d.subfolderPerFile;
            if (state.stackLayers) state.mode = 'size';

            syncControlsFromState();
            updateHeaderButtons();
            if (queue.length > 0) scheduleRecompute(true);
        } catch (err) {
            console.error('Failed to parse extrude settings:', err);
        }
    });
}

function scheduleSaveSettings() {
    if (!pyBridge || !pyBridge.save_extrude_settings) return;
    if (saveSettingsTimer) clearTimeout(saveSettingsTimer);
    saveSettingsTimer = setTimeout(() => {
        const payload = {
            preset: state.preset,
            mode: state.mode,
            dimValue: state.dimValue,
            depthMm: state.depthMm,
            textured: state.textured,
            smooth: state.smooth,
            simplify: state.simplify,
            minArea: state.minArea,
            formats: state.formats,
            customOutDir: state.customOutDir,
            lastSourceDir: state.lastSourceDir,
            subfolderPerFile: state.subfolderPerFile
        };
        pyBridge.save_extrude_settings(JSON.stringify(payload), function () {});
    }, 300);
}

function isAdvancedModifiedFromPreset() {
    const p = PRESETS[state.preset] || PRESETS.stage;
    const expectedMode = p.stackLayers ? 'size' : p.mode;
    return (
        state.textured !== p.textured ||
        state.mode !== expectedMode ||
        Math.abs(state.smooth - p.smooth) > 1e-6 ||
        Math.abs(state.simplify - p.simplify) > 1e-6 ||
        Math.abs(state.minArea - p.minArea) > 1e-6
    );
}

function updatePresetSummaryUI() {
    const p = PRESETS[state.preset] || PRESETS.stage;
    const lbl = document.getElementById('lbl-preset-summary');
    const resetBtn = document.getElementById('btn-reset-preset');
    const modified = isAdvancedModifiedFromPreset();

    if (lbl) {
        if (modified) {
            const texText = state.textured ? 'Textured' : 'Untextured';
            lbl.textContent = `Custom (${texText} · Smooth ${Number(state.smooth).toFixed(1)} px)`;
        } else {
            lbl.textContent = p.summary;
        }
    }
    if (resetBtn) {
        resetBtn.style.display = modified ? 'inline-block' : 'none';
    }
}

function syncSelectedOverrideInputs() {
    const box = document.getElementById('adv-per-file-box');
    if (!box) return;
    const active = getActiveItem();
    if (!active || queue.length <= 1) {
        box.style.display = 'none';
        return;
    }
    box.style.display = 'flex';
    const effectiveMode = state.stackLayers ? 'size' : state.mode;
    const lblOvrDim = document.getElementById('lbl-ovr-dim');
    const inpOvrDim = document.getElementById('inp-ovr-dim');
    const inpOvrDepth = document.getElementById('inp-ovr-depth');

    if (lblOvrDim) lblOvrDim.textContent = effectiveMode === 'height' ? 'Height (m)' : 'Canvas Size (m)';
    if (inpOvrDim) {
        inpOvrDim.placeholder = String(state.dimValue);
        inpOvrDim.disabled = state.stackLayers;
        inpOvrDim.value = state.stackLayers ? '' : active.overrideDim;
    }
    if (inpOvrDepth) {
        inpOvrDepth.placeholder = String(state.depthMm);
        inpOvrDepth.value = active.overrideDepthMm;
    }
}

function onSelectedOverrideInput() {
    const active = getActiveItem();
    if (!active) return;
    const inpOvrDim = document.getElementById('inp-ovr-dim');
    const inpOvrDepth = document.getElementById('inp-ovr-depth');
    if (inpOvrDim && !state.stackLayers) active.overrideDim = inpOvrDim.value.trim();
    if (inpOvrDepth) active.overrideDepthMm = inpOvrDepth.value.trim();
    ensureItemComputed(active);
    renderQueueList();
    refreshWorkspaceUI(false);
}

function syncControlsFromState() {
    const presetSel = document.getElementById('preset-select');
    if (presetSel && PRESETS[state.preset]) presetSel.value = state.preset;

    const effectiveMode = state.stackLayers ? 'size' : state.mode;
    const btnH = document.getElementById('mode-btn-height');
    const btnS = document.getElementById('mode-btn-size');
    const lblDim = document.getElementById('lbl-primary-dim');

    if (btnH) {
        btnH.classList.toggle('active', effectiveMode === 'height');
        btnH.disabled = state.stackLayers;
    }
    if (btnS) {
        btnS.classList.toggle('active', effectiveMode === 'size');
    }
    if (lblDim) {
        lblDim.textContent = effectiveMode === 'height' ? 'Height (m)' : 'Canvas Size (m)';
    }

    const inpDim = document.getElementById('inp-dim');
    if (inpDim) inpDim.value = state.dimValue;

    const inpDepth = document.getElementById('inp-depth-mm');
    if (inpDepth) inpDepth.value = state.depthMm;

    const chkTex = document.getElementById('chk-textured');
    if (chkTex) chkTex.checked = state.textured;

    const rngSmooth = document.getElementById('rng-smooth');
    const valSmooth = document.getElementById('val-smooth');
    if (rngSmooth) rngSmooth.value = state.smooth;
    if (valSmooth) valSmooth.textContent = `${Number(state.smooth).toFixed(1)} px`;

    const rngSimp = document.getElementById('rng-simplify');
    const valSimp = document.getElementById('val-simplify');
    if (rngSimp) rngSimp.value = state.simplify;
    if (valSimp) valSimp.textContent = Number(state.simplify).toFixed(4);

    const inpMinArea = document.getElementById('inp-min-area');
    if (inpMinArea) inpMinArea.value = state.minArea;

    ['obj', 'glb', 'stl'].forEach(fmt => {
        const chk = document.getElementById(`fmt-${fmt}`);
        const pill = document.getElementById(`pill-${fmt}`);
        if (chk) chk.checked = Boolean(state.formats[fmt]);
        if (pill) pill.classList.toggle('active', Boolean(state.formats[fmt]));
    });

    const chkSub = document.getElementById('chk-subfolder');
    if (chkSub) chkSub.checked = state.subfolderPerFile;

    const advBtn = document.getElementById('btn-advanced-toggle');
    const advBody = document.getElementById('advanced-body');
    if (advBtn) advBtn.classList.toggle('open', state.advancedOpen);
    if (advBody) advBody.style.display = state.advancedOpen ? 'flex' : 'none';

    updatePresetSummaryUI();
    syncSelectedOverrideInputs();
    updateOutDirDisplay();
    updateStackPreviewBtnVisibility();
}

function toggleAdvancedPanel() {
    state.advancedOpen = !state.advancedOpen;
    syncControlsFromState();
}

function applyPreset(presetKey) {
    const p = PRESETS[presetKey];
    if (!p) return;
    state.preset = presetKey;
    state.stackLayers = Boolean(p.stackLayers);
    state.mode = state.stackLayers ? 'size' : p.mode;
    state.dimValue = state.mode === 'height' ? p.height : p.size;
    state.depthMm = p.depthMm;
    state.textured = p.textured;
    state.smooth = p.smooth;
    state.simplify = p.simplify;
    state.minArea = p.minArea;
    if (!state.stackLayers) state.stackPreviewAll = false;

    syncControlsFromState();
    renderQueueList();
    scheduleSaveSettings();
    scheduleRecompute(true);
}

function resetRefinementToPreset() {
    const p = PRESETS[state.preset] || PRESETS.stage;
    state.stackLayers = Boolean(p.stackLayers);
    state.mode = state.stackLayers ? 'size' : p.mode;
    state.textured = p.textured;
    state.smooth = p.smooth;
    state.simplify = p.simplify;
    state.minArea = p.minArea;

    syncControlsFromState();
    renderQueueList();
    scheduleSaveSettings();
    scheduleRecompute(true);
}

function onDimensionInput() {
    const dim = parseFloat(document.getElementById('inp-dim')?.value);
    if (Number.isFinite(dim) && dim > 0) state.dimValue = dim;

    const dmm = parseFloat(document.getElementById('inp-depth-mm')?.value);
    if (Number.isFinite(dmm) && dmm > 0) state.depthMm = dmm;

    syncSelectedOverrideInputs();
    renderQueueList();
    scheduleSaveSettings();
    scheduleRecompute(false);
}

function onAdvancedInput() {
    const chkTex = document.getElementById('chk-textured');
    const rngSmooth = document.getElementById('rng-smooth');
    const rngSimp = document.getElementById('rng-simplify');
    const inpMinArea = document.getElementById('inp-min-area');

    if (chkTex) state.textured = chkTex.checked;
    if (rngSmooth) state.smooth = parseFloat(rngSmooth.value) || 0;
    if (rngSimp) state.simplify = parseFloat(rngSimp.value) || 0.0004;
    if (inpMinArea) state.minArea = Math.max(1, parseFloat(inpMinArea.value) || 40);

    const valSmooth = document.getElementById('val-smooth');
    if (valSmooth) valSmooth.textContent = `${Number(state.smooth).toFixed(1)} px`;

    const valSimp = document.getElementById('val-simplify');
    if (valSimp) valSimp.textContent = Number(state.simplify).toFixed(4);

    updatePresetSummaryUI();
    scheduleSaveSettings();
    scheduleRecompute(false);
}

function onSubfolderChange() {
    const chkSub = document.getElementById('chk-subfolder');
    if (chkSub) state.subfolderPerFile = chkSub.checked;
    scheduleSaveSettings();
}

function setScaleMode(mode) {
    if (state.stackLayers && mode === 'height') {
        showToast('Multi-Layer Set uses Full Canvas scale so layers stay aligned.', 'warning');
        return;
    }
    state.mode = mode;
    syncControlsFromState();
    renderQueueList();
    scheduleSaveSettings();
    scheduleRecompute(true);
}

function onFormatChange() {
    state.formats.obj = Boolean(document.getElementById('fmt-obj')?.checked);
    state.formats.glb = Boolean(document.getElementById('fmt-glb')?.checked);
    state.formats.stl = Boolean(document.getElementById('fmt-stl')?.checked);

    ['obj', 'glb', 'stl'].forEach(fmt => {
        const pill = document.getElementById(`pill-${fmt}`);
        if (pill) pill.classList.toggle('active', state.formats[fmt]);
    });

    if (!state.formats.obj && !state.formats.glb && !state.formats.stl) {
        showToast('Select at least one export format.', 'warning');
    }
    updateHeaderButtons();
    scheduleSaveSettings();
}

function updateOutDirDisplay() {
    const lbl = document.getElementById('lbl-outdir');
    const resetBtn = document.getElementById('btn-reset-outdir');
    if (!lbl) return;
    if (state.customOutDir) {
        lbl.textContent = state.customOutDir;
        lbl.title = state.customOutDir;
        if (resetBtn) resetBtn.style.display = 'inline-block';
    } else {
        const active = getActiveItem();
        if (active && active.dir) {
            lbl.textContent = active.dir;
            lbl.title = active.dir;
        } else {
            lbl.textContent = 'Same as PNG file';
            lbl.title = 'Exports next to each source PNG by default';
        }
        if (resetBtn) resetBtn.style.display = 'none';
    }
}

function resolveOpenableFolder() {
    if (state.lastExportedDir) return state.lastExportedDir;
    if (state.customOutDir) return state.customOutDir;
    const active = getActiveItem();
    if (active && active.dir) return active.dir;
    if (state.lastSourceDir) return state.lastSourceDir;
    return '';
}

function updateHeaderButtons() {
    const btnClear = document.getElementById('btn-clear-files');
    const btnExport = document.getElementById('btn-export');
    const lblExport = document.getElementById('lbl-export-btn');
    const btnOpen = document.getElementById('btn-open-folder');

    const hasFiles = queue.length > 0;
    const anyFormat = state.formats.obj || state.formats.glb || state.formats.stl;

    if (btnClear) btnClear.disabled = !hasFiles;
    if (btnExport) btnExport.disabled = !(hasFiles && anyFormat);
    if (lblExport) {
        lblExport.textContent = queue.length > 1 ? `Export (${queue.length})` : 'Export';
    }
    if (btnOpen) {
        btnOpen.disabled = !resolveOpenableFolder();
    }
}

function chooseOutputFolder() {
    if (!pyBridge || !pyBridge.select_output_folder) return;
    const startDir = state.customOutDir || state.lastSourceDir || '';
    pyBridge.select_output_folder(startDir, function (resStr) {
        const res = JSON.parse(resStr);
        if (!res.success) {
            if (!res.cancelled) showToast(res.error || 'Failed to select folder', 'error');
            return;
        }
        state.customOutDir = res.data.dir;
        updateOutDirDisplay();
        updateHeaderButtons();
        scheduleSaveSettings();
    });
}

function resetOutputFolder() {
    state.customOutDir = '';
    updateOutDirDisplay();
    updateHeaderButtons();
    scheduleSaveSettings();
}

function openOutputFolder() {
    if (!pyBridge || !pyBridge.open_output_folder) return;
    const folder = resolveOpenableFolder();
    if (!folder) {
        showToast('No output folder available yet.', 'warning');
        return;
    }
    pyBridge.open_output_folder(folder, function (resStr) {
        const res = JSON.parse(resStr);
        if (!res.success) {
            showToast(res.error || 'Could not open folder', 'error');
        }
    });
}

// --- PNG Queue & Decoding ---

function base64ToUint8Array(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function uint8ToBase64(u8) {
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < u8.length; i += CHUNK) {
        parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK)));
    }
    return btoa(parts.join(''));
}

function invokeReadPng(filePath) {
    return new Promise((resolve) => {
        pyBridge.read_png_file(filePath, function (resStr) {
            try {
                resolve(JSON.parse(resStr));
            } catch (e) {
                resolve({ success: false, error: e.message });
            }
        });
    });
}

function decodePngBytes(pngBytes, meta) {
    return new Promise((resolve, reject) => {
        const blob = new Blob([pngBytes], { type: 'image/png' });
        const objectUrl = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
            try {
                const w = img.naturalWidth || img.width;
                const h = img.naturalHeight || img.height;
                const offCanvas = document.createElement('canvas');
                offCanvas.width = w;
                offCanvas.height = h;
                const ctx = offCanvas.getContext('2d', { willReadFrequently: true });
                ctx.clearRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0);
                const rgba = ctx.getImageData(0, 0, w, h).data;
                const total = w * h;
                const alphaU8 = new Uint8Array(total);
                for (let i = 0, p = 3; i < total; i++, p += 4) {
                    alphaU8[i] = rgba[p];
                }
                const safeStem = sanitizeModelStem(meta.name);
                resolve({
                    id: ++fileIdSeq,
                    name: meta.name,
                    stem: safeStem,
                    baseName: `${safeStem}_extruded`,
                    path: meta.path || '',
                    dir: meta.dir || '',
                    pngBytes,
                    objectUrl,
                    img,
                    w,
                    h,
                    alphaU8,
                    overrideDim: '',
                    overrideDepthMm: '',
                    traceKey: '',
                    trace: null,
                    extrudeKey: '',
                    extruded: null,
                    threeTexture: null
                });
            } catch (err) {
                URL.revokeObjectURL(objectUrl);
                reject(err);
            }
        };
        img.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error(`Failed to decode PNG: ${meta.name}`));
        };
        img.src = objectUrl;
    });
}

async function selectPngFiles() {
    if (!pyBridge || !pyBridge.select_png_files) return;
    pyBridge.select_png_files(state.lastSourceDir || state.customOutDir || '', async function (resStr) {
        const res = JSON.parse(resStr);
        if (!res.success) {
            if (!res.cancelled) showToast(res.error || 'Failed to open file dialog', 'error');
            return;
        }
        const paths = res.data.paths || [];
        if (res.data.dir) {
            state.lastSourceDir = res.data.dir;
            scheduleSaveSettings();
        }
        await loadPngPaths(paths);
    });
}

async function loadPngPaths(paths) {
    if (!paths || paths.length === 0) return;
    showLoading(`Loading PNG 1/${paths.length}...`);
    let addedCount = 0;
    let updatedCount = 0;
    let firstAddedId = null;

    try {
        for (let i = 0; i < paths.length; i++) {
            showLoading(`Loading PNG ${i + 1}/${paths.length}...`);
            const filePath = paths[i];
            const readRes = await invokeReadPng(filePath);
            if (!readRes.success) {
                showToast(readRes.error || `Could not read ${filePath}`, 'error');
                continue;
            }
            const d = readRes.data;
            const pngBytes = base64ToUint8Array(d.base64);
            const item = await decodePngBytes(pngBytes, {
                name: d.name,
                path: d.path,
                dir: d.dir
            });

            const existingIdx = queue.findIndex(it => it.path && it.path === filePath);
            if (existingIdx !== -1) {
                const prev = queue[existingIdx];
                item.id = prev.id;
                item.overrideDim = prev.overrideDim;
                item.overrideDepthMm = prev.overrideDepthMm;
                disposeItemResources(prev);
                ensureItemComputed(item);
                queue[existingIdx] = item;
                if (!firstAddedId) firstAddedId = item.id;
                updatedCount++;
            } else {
                ensureItemComputed(item);
                queue.push(item);
                if (!firstAddedId) firstAddedId = item.id;
                addedCount++;
            }
        }

        if (firstAddedId && (!activeId || addedCount > 0 || updatedCount > 0)) {
            activeId = firstAddedId;
        }
        afterQueueUpdated(true);
        if (addedCount > 0 && updatedCount > 0) {
            showToast(`Loaded ${addedCount} new, refreshed ${updatedCount} PNG`, 'success');
        } else if (addedCount > 0) {
            showToast(`Loaded ${addedCount} PNG${addedCount > 1 ? 's' : ''}`, 'success');
        } else if (updatedCount > 0) {
            showToast(`Refreshed ${updatedCount} PNG${updatedCount > 1 ? 's' : ''}`, 'info');
        }
    } catch (err) {
        showToast(err.message || 'Error loading PNG files', 'error');
    } finally {
        hideLoading();
    }
}

async function loadDroppedFiles(fileList) {
    const pngFiles = Array.from(fileList).filter(f =>
        f.type === 'image/png' || /\.png$/i.test(f.name || '')
    );
    if (pngFiles.length === 0) {
        showToast('Please drop .png image files with transparency.', 'warning');
        return;
    }

    showLoading(`Loading PNG 1/${pngFiles.length}...`);
    let addedCount = 0;
    let updatedCount = 0;
    let firstAddedId = null;

    try {
        for (let i = 0; i < pngFiles.length; i++) {
            const file = pngFiles[i];
            showLoading(`Loading PNG ${i + 1}/${pngFiles.length}...`);
            let diskPath = '';
            let diskDir = '';
            if (pyBridge && typeof pyBridge.get_file_path === 'function') {
                diskPath = pyBridge.get_file_path(file) || '';
                if (diskPath) {
                    const sepIdx = Math.max(diskPath.lastIndexOf('\\'), diskPath.lastIndexOf('/'));
                    if (sepIdx > 0) diskDir = diskPath.slice(0, sepIdx);
                }
            }
            if (diskDir) {
                state.lastSourceDir = diskDir;
                scheduleSaveSettings();
            }

            const ab = await file.arrayBuffer();
            const pngBytes = new Uint8Array(ab);
            const item = await decodePngBytes(pngBytes, {
                name: file.name || `image_${i + 1}.png`,
                path: diskPath,
                dir: diskDir
            });

            const existingIdx = diskPath ? queue.findIndex(it => it.path === diskPath) : -1;
            if (existingIdx !== -1) {
                const prev = queue[existingIdx];
                item.id = prev.id;
                item.overrideDim = prev.overrideDim;
                item.overrideDepthMm = prev.overrideDepthMm;
                disposeItemResources(prev);
                ensureItemComputed(item);
                queue[existingIdx] = item;
                if (!firstAddedId) firstAddedId = item.id;
                updatedCount++;
            } else {
                ensureItemComputed(item);
                queue.push(item);
                if (!firstAddedId) firstAddedId = item.id;
                addedCount++;
            }
        }

        if (firstAddedId) activeId = firstAddedId;
        afterQueueUpdated(true);
        if (addedCount > 0 && updatedCount > 0) {
            showToast(`Loaded ${addedCount} new, refreshed ${updatedCount} PNG`, 'success');
        } else if (addedCount > 0) {
            showToast(`Loaded ${addedCount} PNG${addedCount > 1 ? 's' : ''}`, 'success');
        } else if (updatedCount > 0) {
            showToast(`Refreshed ${updatedCount} PNG${updatedCount > 1 ? 's' : ''}`, 'info');
        }
    } catch (err) {
        showToast(err.message || 'Failed to read dropped PNG', 'error');
    } finally {
        hideLoading();
    }
}

function disposeItemResources(item) {
    if (item.objectUrl) {
        URL.revokeObjectURL(item.objectUrl);
        item.objectUrl = '';
    }
    if (item.threeTexture) {
        item.threeTexture.dispose();
        item.threeTexture = null;
    }
}

function removeQueueItem(id) {
    const idx = queue.findIndex(it => it.id === id);
    if (idx === -1) return;
    disposeItemResources(queue[idx]);
    queue.splice(idx, 1);

    if (activeId === id) {
        activeId = queue.length > 0 ? queue[Math.min(idx, queue.length - 1)].id : null;
    }
    afterQueueUpdated(true);
}

function clearQueue() {
    while (queue.length > 0) {
        disposeItemResources(queue.pop());
    }
    activeId = null;
    state.stackPreviewAll = false;
    afterQueueUpdated(true);
}

function getActiveItem() {
    if (!activeId) return queue[0] || null;
    return queue.find(it => it.id === activeId) || queue[0] || null;
}

function getEffectiveOptionsForItem(item) {
    const effectiveMode = state.stackLayers ? 'size' : state.mode;
    const ovrDim = (!state.stackLayers && item.overrideDim !== '') ? parseFloat(item.overrideDim) : NaN;
    const ovrDepth = item.overrideDepthMm !== '' ? parseFloat(item.overrideDepthMm) : NaN;

    const dim = (Number.isFinite(ovrDim) && ovrDim > 0) ? ovrDim : state.dimValue;
    const depthMm = (Number.isFinite(ovrDepth) && ovrDepth > 0) ? ovrDepth : state.depthMm;

    return {
        mode: effectiveMode,
        height: dim,
        size: dim,
        depthMm,
        stackLayers: state.stackLayers
    };
}

function ensureItemComputed(item) {
    const tKey = `${state.smooth}|${state.simplify}|${state.minArea}`;
    if (!item.trace || item.traceKey !== tKey) {
        item.trace = traceSilhouette(item.alphaU8, item.w, item.h, {
            smooth: state.smooth,
            simplify: state.simplify,
            minArea: state.minArea
        });
        item.traceKey = tKey;
        item.extrudeKey = '';
    }

    const opts = getEffectiveOptionsForItem(item);
    const eKey = `${tKey}|${opts.mode}|${opts.height}|${opts.size}|${opts.depthMm}`;
    if (item.extrudeKey !== eKey) {
        item.extruded = extrudeParts(item.trace, opts);
        item.extrudeKey = eKey;
    }
}

function scheduleRecompute(immediate = false) {
    if (recomputeTimer) clearTimeout(recomputeTimer);
    if (immediate) {
        runRecompute();
    } else {
        recomputeTimer = setTimeout(runRecompute, 130);
    }
}

function runRecompute() {
    const active = getActiveItem();
    if (!active) {
        refreshWorkspaceUI(false);
        return;
    }
    if (state.stackLayers && state.stackPreviewAll) {
        queue.forEach(ensureItemComputed);
    } else {
        ensureItemComputed(active);
    }
    renderQueueList();
    refreshWorkspaceUI(false);
}

function togglePngDrawer(forceState) {
    const qPanel = document.getElementById('queue-panel');
    const chevron = document.getElementById('drawer-chevron');
    if (forceState === 'close') isDrawerMinimized = true;
    else if (forceState === 'open') isDrawerMinimized = false;
    else isDrawerMinimized = !isDrawerMinimized;

    if (qPanel) qPanel.classList.toggle('minimized', isDrawerMinimized);
    if (chevron) {
        chevron.innerHTML = isDrawerMinimized
            ? '<polyline points="15 18 9 12 15 6"></polyline>'
            : '<polyline points="9 18 15 12 9 6"></polyline>';
    }
}

function afterQueueUpdated(fitView = false) {
    const emptyEl = document.getElementById('empty-state');
    const qPanel = document.getElementById('queue-panel');
    const rightControls = document.getElementById('workspace-right-controls');
    const c2dWrap = document.getElementById('canvas-2d-wrap');
    const c3dWrap = document.getElementById('model-view-container');
    const specsPill = document.getElementById('specs-pill');
    const specsLegend2d = document.getElementById('specs-legend-2d');

    const hasFiles = queue.length > 0;
    if (emptyEl) emptyEl.style.display = hasFiles ? 'none' : 'flex';
    if (qPanel) qPanel.style.display = hasFiles ? 'flex' : 'none';
    if (rightControls) rightControls.style.display = hasFiles ? 'flex' : 'none';
    if (specsPill) specsPill.style.display = hasFiles ? 'flex' : 'none';
    if (specsLegend2d) specsLegend2d.style.display = state.view === '2d' ? 'inline-flex' : 'none';

    if (!hasFiles) {
        togglePngDrawer('close');
        prevQueueLen = 0;
        if (c2dWrap) c2dWrap.classList.remove('active');
        if (c3dWrap) c3dWrap.classList.remove('active');
        clear3DSceneMeshes();
    } else {
        if (prevQueueLen <= 1 && queue.length > 1) {
            togglePngDrawer('open');
        } else if (prevQueueLen === 0 && queue.length === 1) {
            togglePngDrawer('close');
        }
        prevQueueLen = queue.length;

        if (c2dWrap) c2dWrap.classList.toggle('active', state.view === '2d');
        if (c3dWrap) c3dWrap.classList.toggle('active', state.view === '3d');
    }

    syncSelectedOverrideInputs();
    updateOutDirDisplay();
    updateHeaderButtons();
    updateStackPreviewBtnVisibility();
    renderQueueList();

    requestAnimationFrame(() => {
        refreshWorkspaceUI(fitView);
    });
}

function updateStackPreviewBtnVisibility() {
    const btnStack = document.getElementById('btn-toggle-stack-preview');
    if (!btnStack) return;
    const show = state.stackLayers && queue.length > 1;
    btnStack.style.display = show ? 'flex' : 'none';
    btnStack.classList.toggle('active', Boolean(show && state.stackPreviewAll));
}

function getItemStatusLevel(item) {
    if (!item.trace) return 'ok';
    if (!item.extruded || item.trace.parts.length === 0) return 'err';
    const d = item.trace.diagnostics;
    if (d.opaqueBackground || d.lowResolution) return 'warn';
    return 'ok';
}

function getItemDimensionLabel(item) {
    if (!item.trace || item.trace.parts.length === 0) return `${item.w} × ${item.h} px`;
    const opts = getEffectiveOptionsForItem(item);
    const longest = Math.max(item.w, item.h);
    const scale = opts.mode === 'height'
        ? (item.trace.artBBox.heightPx > 0 ? opts.height / item.trace.artBBox.heightPx : opts.height / longest)
        : (opts.size / longest);
    const wx = item.trace.artBBox.widthPx * scale;
    const hy = item.trace.artBBox.heightPx * scale;
    const dMm = Math.round(opts.depthMm);
    return `${wx.toFixed(2)} × ${hy.toFixed(2)} m · ${dMm} mm`;
}

function renderQueueList() {
    const listEl = document.getElementById('queue-list');
    const tabCountEl = document.getElementById('drawer-count-tab');
    const hdrCountEl = document.getElementById('drawer-count-header');
    if (tabCountEl) tabCountEl.textContent = String(queue.length);
    if (hdrCountEl) hdrCountEl.textContent = String(queue.length);
    if (!listEl) return;

    listEl.innerHTML = '';

    queue.forEach(item => {
        const status = getItemStatusLevel(item);
        const card = document.createElement('div');
        card.className = 'png-list-item'
            + (item.id === activeId ? ' active' : '')
            + (status === 'warn' ? ' has-warn' : '')
            + (status === 'err' ? ' has-err' : '');

        const hasCustom = (!state.stackLayers && item.overrideDim !== '') || item.overrideDepthMm !== '';
        const subText = getItemDimensionLabel(item);

        card.innerHTML = `
            <img class="png-item-thumb" src="${item.objectUrl}" alt="">
            <div class="png-item-info">
                <span class="png-item-name"></span>
                <span class="png-item-meta ${hasCustom ? 'custom-size' : ''}">${subText}</span>
            </div>
            <button type="button" class="btn-delete-png" title="Remove PNG">✕</button>
        `;
        card.querySelector('.png-item-name').textContent = item.name;
        card.title = `${item.name} (${item.w}×${item.h} px)`;

        card.addEventListener('click', () => {
            if (activeId !== item.id) {
                activeId = item.id;
                ensureItemComputed(item);
                syncSelectedOverrideInputs();
                updateOutDirDisplay();
                renderQueueList();
                refreshWorkspaceUI(true);
            }
        });

        card.querySelector('.btn-delete-png').addEventListener('click', (e) => {
            e.stopPropagation();
            removeQueueItem(item.id);
        });

        listEl.appendChild(card);
    });
}

function renderDiagnostics(active) {
    const strip = document.getElementById('diag-strip');
    if (!strip) return;
    if (!active || !active.trace) {
        strip.style.display = 'none';
        strip.innerHTML = '';
        return;
    }

    const msgs = [];
    const { trace, extruded, w, h } = active;
    const d = trace.diagnostics;

    if (!extruded || trace.parts.length === 0) {
        msgs.push({
            level: 'err',
            text: d.emptyAlpha
                ? 'PNG is completely transparent — 0 shapes found.'
                : '0 shapes survived filtering. Open Advanced Settings and lower Ignore Tiny Specks.'
        });
    } else if (d.opaqueBackground) {
        msgs.push({
            level: 'warn',
            text: 'No transparent background detected — this image will become a solid rectangle. Use a PNG with transparency.'
        });
    }

    if (d.lowResolution) {
        msgs.push({
            level: 'warn',
            text: `Low PNG resolution (${w}×${h} px). 2000+ px PNGs give cleaner, sharper cutouts.`
        });
    }

    if (state.stackLayers && queue.length > 1) {
        const refW = queue[0].w, refH = queue[0].h;
        const mismatch = queue.some(it => it.w !== refW || it.h !== refH);
        if (mismatch) {
            msgs.push({
                level: 'warn',
                text: 'Queued PNGs have different pixel sizes! Multi-Layer Set requires all PNGs to come from the same canvas resolution.'
            });
        }
    }

    if (msgs.length === 0) {
        strip.style.display = 'none';
        strip.innerHTML = '';
        return;
    }

    strip.innerHTML = '';
    msgs.forEach(m => {
        const div = document.createElement('div');
        div.className = `diag-item ${m.level}`;
        div.textContent = m.text;
        strip.appendChild(div);
    });
    strip.style.display = 'flex';
}

function refreshStatsBar(active) {
    const elFile = document.getElementById('lbl-active-file');
    const elRes = document.getElementById('lbl-active-res');
    const elDims = document.getElementById('stat-dims');
    const elShapes = document.getElementById('stat-shapes');
    const elTris = document.getElementById('stat-tris');

    if (!active) {
        if (elFile) elFile.textContent = '3D PREVIEW';
        if (elRes) elRes.style.display = 'none';
        if (elDims) elDims.textContent = '—';
        if (elShapes) elShapes.textContent = '0 shapes';
        if (elTris) elTris.textContent = '0 tris';
        return;
    }

    if (elFile) elFile.textContent = active.name;
    if (elRes) {
        elRes.textContent = `${active.w} × ${active.h} px`;
        elRes.style.display = 'inline-block';
    }

    if (!active.extruded) {
        if (elDims) elDims.textContent = '0 × 0 m';
        if (elShapes) elShapes.textContent = '0 shapes';
        if (elTris) elTris.textContent = '0 tris';
        return;
    }

    const [wx, hy, dz] = active.extruded.extents;
    const thickMm = Math.round(dz * 1000);
    if (elDims) elDims.textContent = `${wx.toFixed(2)} × ${hy.toFixed(2)} m · ${thickMm} mm`;
    const sCount = active.extruded.stats.shapes;
    if (elShapes) elShapes.textContent = `${sCount} shape${sCount === 1 ? '' : 's'}`;
    if (elTris) elTris.textContent = `${active.extruded.stats.triangles.toLocaleString()} tris`;
}

function refreshWorkspaceUI(fitView = false) {
    const active = getActiveItem();
    if (active) ensureItemComputed(active);

    renderDiagnostics(active);
    refreshStatsBar(active);

    if (!active) return;

    if (state.view === '2d') {
        if (fitView) fit2DView();
        else draw2DCanvas();
    } else {
        init3DViewerIfNeeded();
        resize3DViewer();
        rebuild3DPreview(fitView);
    }
}

// --- Workspace View Switching ---

function switchWorkspaceView(view) {
    state.view = view;
    document.getElementById('btn-view-2d')?.classList.toggle('active', view === '2d');
    document.getElementById('btn-view-3d')?.classList.toggle('active', view === '3d');

    const tools2d = document.getElementById('tools-2d');
    const tools3d = document.getElementById('tools-3d');
    if (tools2d) tools2d.style.display = view === '2d' ? 'flex' : 'none';
    if (tools3d) tools3d.style.display = view === '3d' ? 'flex' : 'none';

    const hasFiles = queue.length > 0;
    const c2dWrap = document.getElementById('canvas-2d-wrap');
    const c3dWrap = document.getElementById('model-view-container');
    const specsLegend2d = document.getElementById('specs-legend-2d');

    if (c2dWrap) c2dWrap.classList.toggle('active', hasFiles && view === '2d');
    if (c3dWrap) c3dWrap.classList.toggle('active', hasFiles && view === '3d');
    if (specsLegend2d) specsLegend2d.style.display = view === '2d' ? 'inline-flex' : 'none';

    if (!hasFiles) return;

    if (view === '2d') {
        fit2DView();
    } else {
        init3DViewerIfNeeded();
        resize3DViewer();
        rebuild3DPreview(true);
    }
}

function toggleContours() {
    state.showContours = !state.showContours;
    document.getElementById('btn-toggle-contours')?.classList.toggle('active', state.showContours);
    draw2DCanvas();
}

function toggleWireframe() {
    state.showWireframe = !state.showWireframe;
    document.getElementById('btn-toggle-wire')?.classList.toggle('active', state.showWireframe);
    if (state.view === '3d') rebuild3DPreview(false);
}

function toggleStackPreview() {
    state.stackPreviewAll = !state.stackPreviewAll;
    document.getElementById('btn-toggle-stack-preview')?.classList.toggle('active', state.stackPreviewAll);
    if (state.stackPreviewAll) queue.forEach(ensureItemComputed);
    if (state.view === '3d') rebuild3DPreview(true);
}

// --- 2D Silhouette Inspector ---

function getCheckerPattern(ctx) {
    if (view2D.checkerPattern) return view2D.checkerPattern;
    const tile = document.createElement('canvas');
    tile.width = 24;
    tile.height = 24;
    const tctx = tile.getContext('2d');
    tctx.fillStyle = '#1d1d1d';
    tctx.fillRect(0, 0, 24, 24);
    tctx.fillStyle = '#292929';
    tctx.fillRect(0, 0, 12, 12);
    tctx.fillRect(12, 12, 12, 12);
    view2D.checkerPattern = ctx.createPattern(tile, 'repeat');
    return view2D.checkerPattern;
}

function setup2DCanvasInteractions() {
    const canvas = document.getElementById('silhouette-canvas');
    if (!canvas) return;

    canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0 && e.button !== 1) return;
        view2D.dragging = true;
        view2D.lastX = e.clientX;
        view2D.lastY = e.clientY;
    });

    window.addEventListener('mousemove', (e) => {
        if (!view2D.dragging) return;
        const dx = e.clientX - view2D.lastX;
        const dy = e.clientY - view2D.lastY;
        view2D.lastX = e.clientX;
        view2D.lastY = e.clientY;
        view2D.offsetX += dx;
        view2D.offsetY += dy;
        draw2DCanvas();
    });

    window.addEventListener('mouseup', () => {
        view2D.dragging = false;
    });

    canvas.addEventListener('dblclick', () => fit2DView());

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const active = getActiveItem();
        if (!active) return;
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
        const nextScale = Math.max(0.04, Math.min(30, view2D.scale * factor));
        const ratio = nextScale / view2D.scale;

        view2D.offsetX = mx - (mx - view2D.offsetX) * ratio;
        view2D.offsetY = my - (my - view2D.offsetY) * ratio;
        view2D.scale = nextScale;
        draw2DCanvas();
    }, { passive: false });
}

function fit2DView() {
    const active = getActiveItem();
    const canvas = document.getElementById('silhouette-canvas');
    if (!active || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const pad = 44;
    const sx = (rect.width - pad * 2) / active.w;
    const sy = (rect.height - pad * 2) / active.h;
    view2D.scale = Math.max(0.04, Math.min(sx, sy));
    view2D.offsetX = (rect.width - active.w * view2D.scale) * 0.5;
    view2D.offsetY = (rect.height - active.h * view2D.scale) * 0.5;
    draw2DCanvas();
}

function draw2DCanvas() {
    const canvas = document.getElementById('silhouette-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(rect.width * dpr);
    const ch = Math.round(rect.height * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const active = getActiveItem();
    if (!active) return;

    const { w, h, img, trace } = active;
    const s = view2D.scale;
    const ox = view2D.offsetX;
    const oy = view2D.offsetY;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, w * s, h * s);
    ctx.clip();
    ctx.fillStyle = getCheckerPattern(ctx);
    ctx.fillRect(ox, oy, w * s, h * s);
    ctx.drawImage(img, ox, oy, w * s, h * s);
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, w * s, h * s);

    if (state.showContours && trace) {
        const showVerts = s * Math.max(w, h) > 1500;
        const drawRing = (ring, color) => {
            if (!ring || ring.length < 2) return;
            ctx.beginPath();
            ctx.moveTo(ox + ring[0][0] * s, oy + ring[0][1] * s);
            for (let i = 1; i < ring.length; i++) {
                ctx.lineTo(ox + ring[i][0] * s, oy + ring[i][1] * s);
            }
            ctx.closePath();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.75;
            ctx.stroke();

            if (showVerts) {
                ctx.fillStyle = color;
                for (let i = 0; i < ring.length; i++) {
                    ctx.fillRect(ox + ring[i][0] * s - 2, oy + ring[i][1] * s - 2, 4, 4);
                }
            }
        };

        for (const c of trace.imageContours) {
            drawRing(c.exterior, '#00e676');
            for (const hr of c.holes) {
                drawRing(hr, '#ff5252');
            }
        }
    }
}

// --- 3D Interactive Preview ---

function init3DViewerIfNeeded() {
    if (threeCtx) return;
    const container = document.getElementById('model-view-container');
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x161616);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 2000);
    camera.position.set(0, 1.2, 5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.05;
    controls.maxDistance = 500;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    scene.environment = pmrem.fromScene(new RoomEnvironment()).texture;
    pmrem.dispose();

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.7);
    keyLight.position.set(4, 6, 8);
    scene.add(keyLight);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const gridHelper = new THREE.GridHelper(10, 10, 0x444444, 0x262626);
    scene.add(gridHelper);

    threeCtx = { scene, camera, renderer, controls, modelGroup, gridHelper };
    resize3DViewer();

    function animate() {
        requestAnimationFrame(animate);
        if (state.view !== '3d' || queue.length === 0) return;
        controls.update();
        renderer.render(scene, camera);
    }
    animate();
}

function resize3DViewer() {
    if (!threeCtx) return;
    const container = document.getElementById('model-view-container');
    if (!container) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w < 2 || h < 2) return;
    threeCtx.camera.aspect = w / h;
    threeCtx.camera.updateProjectionMatrix();
    threeCtx.renderer.setSize(w, h);
}

function clear3DSceneMeshes() {
    if (!threeCtx) return;
    const grp = threeCtx.modelGroup;
    while (grp.children.length > 0) {
        const obj = grp.children.pop();
        obj.traverse((child) => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                else child.material.dispose();
            }
        });
    }
}

function getOrCreateThreeTexture(item) {
    if (!item.threeTexture) {
        const tex = new THREE.Texture(item.img);
        tex.flipY = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        item.threeTexture = tex;
    }
    return item.threeTexture;
}

function buildItemThreeMesh(item, zOffset = 0) {
    if (!item.extruded) return null;
    const { positions, normals, uvsGltf, indices } = item.extruded;

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvsGltf, 2));
    geom.setIndex(new THREE.BufferAttribute(indices, 1));

    const mat = new THREE.MeshStandardMaterial({
        color: state.textured ? 0xffffff : 0xd9d9d9,
        map: state.textured ? getOrCreateThreeTexture(item) : null,
        roughness: 0.92,
        metalness: 0.0,
        polygonOffset: state.showWireframe,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1
    });

    const holder = new THREE.Group();
    holder.position.z = zOffset;

    const mesh = new THREE.Mesh(geom, mat);
    holder.add(mesh);

    if (state.showWireframe) {
        const wireMat = new THREE.MeshBasicMaterial({
            color: 0xfdd835,
            wireframe: true,
            transparent: true,
            opacity: 0.38
        });
        const wireMesh = new THREE.Mesh(geom.clone(), wireMat);
        holder.add(wireMesh);
    }

    return holder;
}

function rebuild3DPreview(resetCam = false) {
    if (!threeCtx) return;
    clear3DSceneMeshes();

    const itemsToRender = (state.stackLayers && state.stackPreviewAll && queue.length > 1)
        ? queue
        : (getActiveItem() ? [getActiveItem()] : []);

    let minY = Infinity;
    let maxSpan = 1;
    let zCursor = 0;

    itemsToRender.forEach((item) => {
        ensureItemComputed(item);
        if (!item.extruded) return;
        const holder = buildItemThreeMesh(item, zCursor);
        if (holder) {
            threeCtx.modelGroup.add(holder);
            minY = Math.min(minY, item.extruded.bounds.min[1]);
            maxSpan = Math.max(maxSpan, item.extruded.extents[0], item.extruded.extents[1]);
            zCursor += item.extruded.depth + Math.max(0.02, maxSpan * 0.03);
        }
    });

    if (Number.isFinite(minY)) {
        const gridSpan = Math.max(2, Math.ceil(maxSpan * 2));
        threeCtx.scene.remove(threeCtx.gridHelper);
        if (threeCtx.gridHelper.geometry) threeCtx.gridHelper.geometry.dispose();
        if (threeCtx.gridHelper.material) {
            if (Array.isArray(threeCtx.gridHelper.material)) threeCtx.gridHelper.material.forEach(m => m.dispose());
            else threeCtx.gridHelper.material.dispose();
        }
        const divisions = Math.min(40, Math.max(4, Math.round(gridSpan)));
        threeCtx.gridHelper = new THREE.GridHelper(gridSpan, divisions, 0x444444, 0x252525);
        threeCtx.gridHelper.position.y = minY;
        threeCtx.scene.add(threeCtx.gridHelper);
    }

    if (resetCam) reset3DCamera();
}

function reset3DCamera() {
    if (!threeCtx) return;
    const box = new THREE.Box3().setFromObject(threeCtx.modelGroup);
    if (box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.2);

    const fovRad = (threeCtx.camera.fov * Math.PI) / 180;
    const tanHalfV = Math.tan(fovRad / 2);
    const tanHalfH = Math.max(0.2, tanHalfV * (threeCtx.camera.aspect || 1));
    const distV = size.y / (2 * tanHalfV);
    const distH = size.x / (2 * tanHalfH);
    const dist = Math.max(distV, distH, size.z * 1.5, 0.25) * 1.38;

    threeCtx.controls.target.copy(center);
    threeCtx.camera.position.set(center.x + dist * 0.32, center.y + dist * 0.2, center.z + dist);
    threeCtx.camera.near = Math.max(0.005, maxDim / 500);
    threeCtx.camera.far = Math.max(200, dist * 25);
    threeCtx.camera.updateProjectionMatrix();
    threeCtx.controls.update();
}

// --- Drag & Drop ---

function setupDragAndDrop() {
    const dragOverlay = document.getElementById('drag-overlay');
    let dragCounter = 0;

    window.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragCounter++;
        if (dragOverlay) dragOverlay.classList.add('active');
    });

    window.addEventListener('dragover', (e) => {
        e.preventDefault();
    });

    window.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter <= 0) {
            dragCounter = 0;
            if (dragOverlay) dragOverlay.classList.remove('active');
        }
    });

    window.addEventListener('drop', (e) => {
        e.preventDefault();
        dragCounter = 0;
        if (dragOverlay) dragOverlay.classList.remove('active');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            loadDroppedFiles(e.dataTransfer.files);
        }
    });
}

// --- Batch Export ---

function invokeSelectOutFolder(defaultDir) {
    return new Promise((resolve) => {
        pyBridge.select_output_folder(defaultDir, function (resStr) {
            try {
                resolve(JSON.parse(resStr));
            } catch (e) {
                resolve({ success: false, error: e.message });
            }
        });
    });
}

function invokeWriteFiles(payload) {
    return new Promise((resolve) => {
        pyBridge.write_model_files(JSON.stringify(payload), function (resStr) {
            try {
                resolve(JSON.parse(resStr));
            } catch (e) {
                resolve({ success: false, error: e.message });
            }
        });
    });
}

async function exportAllModels() {
    if (!pyBridge || queue.length === 0) return;

    const { obj, glb, stl } = state.formats;
    if (!obj && !glb && !stl) {
        showToast('Select at least one export format.', 'warning');
        return;
    }

    let fallbackDir = state.customOutDir;
    const needsFolder = !fallbackDir && queue.some(it => !it.dir);
    if (needsFolder) {
        const pick = await invokeSelectOutFolder(state.lastSourceDir || '');
        if (!pick.success) {
            if (!pick.cancelled) showToast(pick.error || 'Could not select output folder', 'error');
            return;
        }
        fallbackDir = pick.data.dir;
        state.customOutDir = fallbackDir;
        updateOutDirDisplay();
        scheduleSaveSettings();
    }

    showLoading(`Exporting 1/${queue.length}...`);
    let exportedModels = 0;
    let skippedModels = 0;
    let lastDir = '';
    const usedTargetStems = new Map();

    try {
        for (let i = 0; i < queue.length; i++) {
            const item = queue[i];
            showLoading(`Extruding ${item.name} (${i + 1}/${queue.length})...`);
            await new Promise(r => setTimeout(r, 15));

            ensureItemComputed(item);
            if (!item.extruded) {
                skippedModels++;
                continue;
            }

            const outDir = state.customOutDir || item.dir || fallbackDir;
            const stemKey = `${String(outDir).toLowerCase()}|${item.stem.toLowerCase()}`;
            const stemCount = (usedTargetStems.get(stemKey) || 0) + 1;
            usedTargetStems.set(stemKey, stemCount);
            const exportStem = stemCount > 1 ? `${item.stem}_${stemCount}` : item.stem;
            const exportBaseName = `${exportStem}_extruded`;

            const filesToWrite = [];

            if (obj) {
                const objOut = exportOBJ(item.extruded, exportBaseName, state.textured);
                filesToWrite.push({
                    filename: `${objOut.safeBase}.obj`,
                    encoding: 'utf8',
                    content: objOut.objText
                });
                filesToWrite.push({
                    filename: `${objOut.safeBase}.mtl`,
                    encoding: 'utf8',
                    content: objOut.mtlText
                });
                if (objOut.texFilename) {
                    if (item.path) {
                        filesToWrite.push({
                            filename: objOut.texFilename,
                            copyFromPath: item.path
                        });
                    } else {
                        filesToWrite.push({
                            filename: objOut.texFilename,
                            encoding: 'base64',
                            content: uint8ToBase64(item.pngBytes)
                        });
                    }
                }
            }

            if (glb) {
                const glbBytes = exportGLB(item.extruded, item.pngBytes, state.textured, exportBaseName);
                filesToWrite.push({
                    filename: `${exportBaseName}.glb`,
                    encoding: 'base64',
                    content: uint8ToBase64(glbBytes)
                });
            }

            if (stl) {
                const stlBytes = exportSTL(item.extruded, exportBaseName);
                filesToWrite.push({
                    filename: `${exportBaseName}.stl`,
                    encoding: 'base64',
                    content: uint8ToBase64(stlBytes)
                });
            }

            const writeRes = await invokeWriteFiles({
                outDir,
                subfolderName: state.subfolderPerFile ? exportStem : '',
                files: filesToWrite
            });

            if (!writeRes.success) {
                throw new Error(writeRes.error || `Failed writing ${exportBaseName}`);
            }

            lastDir = state.subfolderPerFile ? outDir : writeRes.data.targetDir;
            exportedModels++;
        }

        if (lastDir) {
            state.lastExportedDir = lastDir;
            updateHeaderButtons();
        }

        if (exportedModels > 0) {
            const msg = skippedModels > 0
                ? `Exported ${exportedModels} model(s) (${skippedModels} empty skipped)`
                : `Exported ${exportedModels} model${exportedModels > 1 ? 's' : ''} successfully!`;
            showToast(msg, 'success', 4000);
        } else {
            showToast('No models exported — all queued PNGs produced 0 shapes.', 'error', 4000);
        }
    } catch (err) {
        showToast(err.message || 'Export failed', 'error', 4500);
    } finally {
        hideLoading();
    }
}
