import './components/toolbar';
import './components/layer-panel';
import './components/loading-overlay';

import {
  ModelLoadedEvent,
  OpenFileEvent,
  ResetCameraEvent,
  ToggleGroupEvent,
  ToggleWireframeEvent
} from '@/common/events';
import { trusted } from '@/common/trusted-json';
import type { SkpModelData } from '@/common/types';

import { LayerPanel } from './components/layer-panel';
import {
  getCameraState,
  initViewer,
  loadModel,
  onCameraChange,
  resetCamera,
  setCameraState,
  setGroupVisibility,
  toggleWireframe
} from './viewer';

const container = document.getElementById('viewer-container')!;
initViewer(container);

// Current file path for per-file state
let currentFilePath: string | null = null;

// View state type
interface ViewState {
  file: string;
  hiddenGroups: string[];
  camera: {
    position: { x: number; y: number; z: number };
    target: { x: number; y: number; z: number };
  };
}

// Event listeners
document.addEventListener(ToggleWireframeEvent.type, () => {
  toggleWireframe();
});

document.addEventListener(ResetCameraEvent.type, () => {
  resetCamera();
});

document.addEventListener(ToggleGroupEvent.type, (e: ToggleGroupEvent) => {
  setGroupVisibility(e.groupName, e.visible);
  debounceSaveState();
});

// Debounced state saving
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function debounceSaveState() {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    void saveState();
  }, 1000);
}

async function saveState() {
  if (currentFilePath === null) return;

  // Collect hidden groups from layer-panel visibility
  const layerPanel = document.getElementById('layer-panel');
  const hiddenGroups: string[] = [];
  if (layerPanel instanceof LayerPanel) {
    for (const [name, visible] of layerPanel.getVisibility()) {
      if (!visible) hiddenGroups.push(name);
    }
  }

  const state: ViewState = {
    file: currentFilePath,
    hiddenGroups,
    camera: getCameraState()
  };

  try {
    await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state)
    });
  } catch {
    // ignore save errors
  }
}

async function loadSavedState(): Promise<ViewState | null> {
  try {
    const res = await fetch('/api/state');
    return trusted<ViewState | null>(await res.json());
  } catch {
    return null;
  }
}

// Load model from API
async function openModel(path: string) {
  document.dispatchEvent(new Event('model-loading'));
  try {
    const res = await fetch(`/api/open?path=${encodeURIComponent(path)}`);
    const data = trusted<SkpModelData | { error: string }>(await res.json());
    if ('error' in data) {
      console.error('Failed to load model:', data.error);
      document.dispatchEvent(new Event('model-load-failed'));
      return;
    }

    currentFilePath = path;

    // Check saved state for this file
    const savedState = await loadSavedState();
    const hasState = savedState !== null && savedState.file === path;
    const hiddenGroups = hasState
      ? new Set(savedState.hiddenGroups)
      : undefined;

    loadModel(data, hiddenGroups);
    document.dispatchEvent(new ModelLoadedEvent(data, path, hiddenGroups));

    // Restore camera if we have state for this file
    if (hasState) {
      setCameraState(savedState.camera);
    }
  } catch (err) {
    console.error('Failed to load model:', err);
    document.dispatchEvent(new Event('model-load-failed'));
  }
}

// Listen for camera changes
onCameraChange(() => {
  debounceSaveState();
});

// Open file when user picks one via toolbar
document.addEventListener(OpenFileEvent.type, (e: OpenFileEvent) => {
  void openModel(e.path);
});

// Reopen whatever was open when the app last quit, so launching lands back
// where you left off. openModel restores the camera and hidden groups from the
// same saved state, and the app process only hands back a path that still
// exists — anything else starts empty.
async function restoreLastFile() {
  try {
    const res = await fetch('/api/last-file');
    const { path } = trusted<{ path: string | null }>(await res.json());
    if (path !== null) await openModel(path);
  } catch {
    // start with an empty viewport
  }
}

void restoreLastFile();
