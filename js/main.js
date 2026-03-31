/**
 * TRANSIT — main entry point. Initializes all modules, wires up WS messages,
 * manages edit modes and keyboard shortcuts.
 */

import { WSClient } from './ws_client.js';
import { Globe } from './globe.js';
import { PathEditor } from './path_editor.js';
import { EnvEditor } from './env_editor.js';
import { Layers } from './layers.js';
import { DeviationDisplay } from './deviation_display.js';
import { DeviationChart } from './deviation_chart.js';
import { StatusBar } from './status_bar.js';
import { Panel } from './panel.js';

// -- Modules --
const ws = new WSClient();
const globe = new Globe('cesium-container');
const pathEditor = new PathEditor(globe, ws);
const envEditor = new EnvEditor(globe, ws);
const layers = new Layers(globe);
const deviationDisplay = new DeviationDisplay(globe);
const deviationChart = new DeviationChart('deviation-chart');
const statusBar = new StatusBar(globe);
const panel = new Panel(ws);

let currentMode = 'path';
let currentState = null;
let subscriptionConfigs = {};  // name -> config from backend

// -- WS event wiring --

ws.on('_connected', () => {
    statusBar.setConnected(true);
});

ws.on('_disconnected', () => {
    statusBar.setConnected(false);
});

ws.on('cesium_config', (msg) => {
    globe.init(msg);
    pathEditor.init();
    envEditor.init();
    statusBar.init();
    setMode('path');
});

ws.on('state_update', (msg) => {
    currentState = msg.state;
    pathEditor.updateFromState(currentState.path);
    envEditor.updateFromState(currentState.environment);
    panel.updateFromState(currentState);
});

ws.on('subscribed_path', (msg) => {
    const cfg = subscriptionConfigs[msg.name];
    const color = cfg ? cfg.color : '#FF6B35';
    const visible = cfg ? cfg.visible : true;
    layers.updatePath(msg.name, msg.path, color, visible);
});

ws.on('subscribed_environment', (msg) => {
    const cfg = subscriptionConfigs[msg.name];
    const color = cfg ? cfg.color : '#FF6B35';
    const visible = cfg ? cfg.visible : true;
    layers.updateEnvironment(msg.name, msg.environment, color, visible);
});

ws.on('deviation_update', (msg) => {
    const userWps = currentState ? currentState.path.waypoints : [];
    deviationDisplay.update(msg.comparisons, userWps, null);
    deviationChart.draw(msg.comparisons);
    panel.updateDeviationMetrics(msg.comparisons);
});

ws.on('publish_status', (msg) => {
    statusBar.updatePublishStatus(msg.publishers);
});

ws.on('subscription_status', (msg) => {
    panel.updateSubscriptionStatus(msg.subscriptions);
});

ws.on('path_saved', (msg) => {
    if (msg.download_data) {
        panel.triggerDownload(msg.download_data);
    }
});

ws.on('saved_paths_list', (msg) => {
    panel.updateSavedPathsList(msg.files);
});

ws.on('path_loaded', () => {
    // State update follows automatically
});

// -- Mode management --

function setMode(mode) {
    // Deactivate previous mode
    pathEditor.deactivate();
    pathEditor.deactivateSelectMode();
    envEditor.deactivateObstacleMode();
    envEditor.deactivateKeepoutMode();
    envEditor.deactivateSelectMode();

    currentMode = mode;

    // Activate new mode
    switch (mode) {
        case 'path':
            pathEditor.activate();
            break;
        case 'obstacle':
            envEditor.activateObstacleMode();
            break;
        case 'keepout':
            envEditor.activateKeepoutMode();
            break;
        case 'select':
            pathEditor.activateSelectMode();
            envEditor.activateSelectMode();
            break;
    }

    // Update toolbar buttons
    document.querySelectorAll('.toolbar__btn[data-mode]').forEach(btn => {
        btn.classList.toggle('toolbar__btn--active', btn.dataset.mode === mode);
    });
}

// -- Toolbar events --

document.querySelectorAll('.toolbar__btn[data-mode]').forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
});

document.getElementById('btn-2d3d').addEventListener('click', () => {
    const label = globe.toggle2D3D();
    document.getElementById('btn-2d3d').textContent = label;
});

// -- Keyboard shortcuts --

document.addEventListener('keydown', (e) => {
    // Don't trigger shortcuts when typing in inputs
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
        return;
    }

    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
    const mod = isMac ? e.metaKey : e.ctrlKey;

    if (mod && e.shiftKey && e.key === 'Z') {
        e.preventDefault();
        ws.send({ type: 'redo' });
    } else if (mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        ws.send({ type: 'undo' });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
        // Delete selected element — handled per mode
        // For now, this is a no-op; selection tracking would go here
    } else if (e.key === 'Escape') {
        setMode('select');
    } else if (e.key === '1') {
        setMode('path');
    } else if (e.key === '2') {
        setMode('obstacle');
    } else if (e.key === '3') {
        setMode('keepout');
    } else if (e.key === '4') {
        setMode('select');
    }
});

// -- Track subscription configs for layer rendering --

// Intercept add_subscription to track config locally
const origSend = ws.send.bind(ws);
ws.send = function(msg) {
    if (msg.type === 'add_subscription' && msg.config) {
        subscriptionConfigs[msg.config.name] = msg.config;
        panel.onSubscriptionAdded(msg.config.name, msg.config);
    } else if (msg.type === 'update_subscription') {
        const cfg = subscriptionConfigs[msg.name];
        if (cfg && msg.updates) {
            Object.assign(cfg, msg.updates);
            if ('visible' in msg.updates) {
                layers.setVisibility(msg.name, msg.updates.visible);
            }
        }
    } else if (msg.type === 'remove_subscription') {
        delete subscriptionConfigs[msg.name];
        layers.remove(msg.name);
    }
    origSend(msg);
};

// -- Initialize --

panel.init();
ws.connect();
