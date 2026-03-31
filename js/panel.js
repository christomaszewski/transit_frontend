/**
 * Side panel — tab switching, waypoint table, environment lists,
 * subscription management, deviation config, publish config.
 */

export class Panel {
    constructor(wsClient) {
        this._ws = wsClient;
        this._currentState = null;
        this._subscriptionConfigs = {};   // name -> { color, visible, topic, msg_type }
        this._subscriptionStatuses = {};  // name -> { active, receiving }
    }

    init() {
        this._initTabs();
        this._initPanelToggle();
        this._initPathActions();
        this._initFileIO();
        this._initSubscriptions();
        this._initDeviationConfig();
        this._initPublishConfig();
    }

    // -- State update --

    updateFromState(state) {
        this._currentState = state;
        this._updateWaypointTable(state.path);
        this._updatePathSummary(state.path);
        this._updateEnvironmentLists(state.environment);
        this._updateUndoRedo(state.can_undo, state.can_redo);
    }

    updateSubscriptionStatus(statuses) {
        for (const s of (statuses || [])) {
            this._subscriptionStatuses[s.name] = s;
        }
        this._renderSubscriptionList();
    }

    // -- Tabs --

    _initTabs() {
        const tabs = document.querySelectorAll('.panel__tab');
        const contents = document.querySelectorAll('.panel__content');

        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('panel__tab--active'));
                contents.forEach(c => c.classList.remove('panel__content--active'));
                tab.classList.add('panel__tab--active');
                const target = document.querySelector(`.panel__content[data-tab="${tab.dataset.tab}"]`);
                if (target) target.classList.add('panel__content--active');
            });
        });
    }

    _initPanelToggle() {
        const panel = document.getElementById('side-panel');
        const toggle = document.getElementById('panel-toggle');
        toggle.addEventListener('click', () => {
            panel.classList.toggle('collapsed');
            toggle.textContent = panel.classList.contains('collapsed') ? '\u203A' : '\u2039';
            // Trigger Cesium resize
            setTimeout(() => window.dispatchEvent(new Event('resize')), 250);
        });
    }

    // -- Waypoint table --

    _updateWaypointTable(pathState) {
        const tbody = document.getElementById('waypoint-tbody');
        tbody.innerHTML = '';

        const waypoints = pathState.waypoints || [];
        for (let i = 0; i < waypoints.length; i++) {
            const wp = waypoints[i];
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${i}</td>
                <td><input type="number" step="0.00001" value="${wp.lat.toFixed(5)}" data-field="lat" data-index="${i}"></td>
                <td><input type="number" step="0.00001" value="${wp.lon.toFixed(5)}" data-field="lon" data-index="${i}"></td>
                <td><input type="number" step="0.1" value="${wp.alt}" data-field="alt" data-index="${i}"></td>
                <td><input type="datetime-local" value="${this._isoToLocal(wp.desired_time)}" data-field="time" data-index="${i}"></td>
                <td><input type="number" step="0.1" min="0" value="${wp.speed_to_next}" data-field="speed" data-index="${i}"></td>
                <td><button class="wp-delete-btn" data-index="${i}">&times;</button></td>
            `;
            tbody.appendChild(tr);
        }

        // Wire events
        tbody.querySelectorAll('input').forEach(input => {
            input.addEventListener('change', (e) => this._onWaypointEdit(e.target));
        });
        tbody.querySelectorAll('.wp-delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this._ws.send({ type: 'delete_waypoint', index: parseInt(e.target.dataset.index) });
            });
        });
    }

    _onWaypointEdit(input) {
        const idx = parseInt(input.dataset.index);
        const field = input.dataset.field;

        if (field === 'lat' || field === 'lon') {
            const wp = this._currentState.path.waypoints[idx];
            this._ws.send({
                type: 'move_waypoint',
                index: idx,
                lat: field === 'lat' ? parseFloat(input.value) : wp.lat,
                lon: field === 'lon' ? parseFloat(input.value) : wp.lon,
            });
        } else if (field === 'alt') {
            this._ws.send({ type: 'set_waypoint_alt', index: idx, alt: parseFloat(input.value) });
        } else if (field === 'time') {
            const iso = input.value ? new Date(input.value).toISOString() : null;
            this._ws.send({ type: 'set_waypoint_time', index: idx, desired_time: iso });
        } else if (field === 'speed') {
            this._ws.send({ type: 'set_waypoint_speed', index: idx, speed_to_next: parseFloat(input.value) });
        }
    }

    _updatePathSummary(pathState) {
        const dist = pathState.total_distance_m || 0;
        const distStr = dist >= 1000 ? `${(dist / 1000).toFixed(2)} km` : `${dist.toFixed(1)} m`;
        document.getElementById('path-distance').textContent = distStr;

        const time = pathState.estimated_time_s || 0;
        const timeStr = time >= 3600
            ? `${(time / 3600).toFixed(1)} h`
            : time >= 60
                ? `${(time / 60).toFixed(1)} min`
                : `${time.toFixed(0)} s`;
        document.getElementById('path-time').textContent = timeStr;
    }

    // -- Environment lists --

    _updateEnvironmentLists(envState) {
        // Obstacles
        const obsList = document.getElementById('obstacles-list');
        obsList.innerHTML = '';
        for (const obs of (envState.obstacles || [])) {
            const div = document.createElement('div');
            div.className = 'list-item';
            div.innerHTML = `
                <span class="list-item__name">${obs.id} (${obs.lat.toFixed(4)}, ${obs.lon.toFixed(4)}) r=${obs.radius}m</span>
                <button class="list-item__btn" data-action="delete-obstacle" data-id="${obs.id}">&times;</button>
            `;
            obsList.appendChild(div);
        }
        obsList.querySelectorAll('[data-action="delete-obstacle"]').forEach(btn => {
            btn.addEventListener('click', () => {
                this._ws.send({ type: 'delete_obstacle', id: btn.dataset.id });
            });
        });

        // Keepout zones
        const kozList = document.getElementById('keepout-list');
        kozList.innerHTML = '';
        for (const koz of (envState.keepout_zones || [])) {
            const div = document.createElement('div');
            div.className = 'list-item';
            div.innerHTML = `
                <span class="list-item__name">${koz.id} (${koz.vertices.length} vertices)</span>
                <button class="list-item__btn" data-action="delete-keepout" data-id="${koz.id}">&times;</button>
            `;
            kozList.appendChild(div);
        }
        kozList.querySelectorAll('[data-action="delete-keepout"]').forEach(btn => {
            btn.addEventListener('click', () => {
                this._ws.send({ type: 'delete_keepout_zone', zone_id: btn.dataset.id });
            });
        });
    }

    // -- Undo/redo buttons --

    _updateUndoRedo(canUndo, canRedo) {
        document.getElementById('btn-undo').disabled = !canUndo;
        document.getElementById('btn-redo').disabled = !canRedo;
    }

    // -- Path actions --

    _initPathActions() {
        document.getElementById('btn-reverse').addEventListener('click', () => {
            this._ws.send({ type: 'reverse_path' });
        });
        document.getElementById('btn-clear').addEventListener('click', () => {
            this._ws.send({ type: 'clear_path' });
        });
        document.getElementById('btn-undo').addEventListener('click', () => {
            this._ws.send({ type: 'undo' });
        });
        document.getElementById('btn-redo').addEventListener('click', () => {
            this._ws.send({ type: 'redo' });
        });
    }

    // -- File I/O --

    _initFileIO() {
        document.getElementById('btn-save').addEventListener('click', () => {
            const filename = document.getElementById('save-filename').value.trim();
            if (filename) {
                this._ws.send({ type: 'save_path', filename });
            }
        });

        document.getElementById('btn-load-list').addEventListener('click', () => {
            this._ws.send({ type: 'list_saved_paths' });
            document.getElementById('saved-paths-list').hidden = false;
        });

        document.getElementById('btn-upload').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                try {
                    const data = JSON.parse(ev.target.result);
                    this._ws.send({ type: 'upload_path', data });
                } catch (err) {
                    console.error('Invalid JSON file:', err);
                }
            };
            reader.readAsText(file);
            e.target.value = '';
        });
    }

    updateSavedPathsList(files) {
        const list = document.getElementById('saved-paths-list');
        list.innerHTML = '';
        for (const f of files) {
            const div = document.createElement('div');
            div.className = 'saved-path-item';
            div.innerHTML = `<span>${f.filename}</span><span style="color:#999">${f.modified || ''}</span>`;
            div.addEventListener('click', () => {
                this._ws.send({ type: 'load_path', filename: f.filename });
                list.hidden = true;
            });
            list.appendChild(div);
        }
    }

    triggerDownload(data) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = data.path?.path_id ? `${data.path.path_id}.json` : 'transit_path.json';
        a.click();
        URL.revokeObjectURL(url);
    }

    // -- Subscriptions --

    _initSubscriptions() {
        document.getElementById('btn-add-sub').addEventListener('click', () => {
            const name = document.getElementById('sub-name').value.trim();
            const topic = document.getElementById('sub-topic').value.trim();
            const msgType = document.getElementById('sub-msg-type').value;
            const color = document.getElementById('sub-color').value;

            if (!name || !topic) return;
            this._ws.send({
                type: 'add_subscription',
                config: { name, topic, msg_type: msgType, color, visible: true },
            });
            this._subscriptionConfigs[name] = { color, visible: true, topic, msg_type: msgType };
            this._renderSubscriptionList();
            this._updateDeviationSelectors();

            // Clear form
            document.getElementById('sub-name').value = '';
            document.getElementById('sub-topic').value = '';
        });
    }

    onSubscriptionAdded(name, config) {
        this._subscriptionConfigs[name] = config;
        this._renderSubscriptionList();
        this._updateDeviationSelectors();
    }

    _renderSubscriptionList() {
        const list = document.getElementById('subscriptions-list');
        list.innerHTML = '';

        for (const [name, cfg] of Object.entries(this._subscriptionConfigs)) {
            const status = this._subscriptionStatuses[name] || {};
            const div = document.createElement('div');
            div.className = 'list-item';
            div.innerHTML = `
                <div class="list-item__color" style="background:${cfg.color}"></div>
                <span class="list-item__name">${name}</span>
                <span class="list-item__status ${status.receiving ? 'list-item__status--active' : 'list-item__status--inactive'}"></span>
                <button class="list-item__btn" data-action="toggle-vis" data-name="${name}" title="Toggle visibility">${cfg.visible ? '\u{1F441}' : '\u{1F441}\u{200D}\u{1F5E8}'}</button>
                <button class="list-item__btn" data-action="remove-sub" data-name="${name}">&times;</button>
            `;
            list.appendChild(div);
        }

        list.querySelectorAll('[data-action="toggle-vis"]').forEach(btn => {
            btn.addEventListener('click', () => {
                const name = btn.dataset.name;
                const cfg = this._subscriptionConfigs[name];
                if (cfg) {
                    cfg.visible = !cfg.visible;
                    this._ws.send({
                        type: 'update_subscription',
                        name,
                        updates: { visible: cfg.visible },
                    });
                    this._renderSubscriptionList();
                }
            });
        });

        list.querySelectorAll('[data-action="remove-sub"]').forEach(btn => {
            btn.addEventListener('click', () => {
                const name = btn.dataset.name;
                this._ws.send({ type: 'remove_subscription', name });
                delete this._subscriptionConfigs[name];
                delete this._subscriptionStatuses[name];
                this._renderSubscriptionList();
                this._updateDeviationSelectors();
            });
        });
    }

    // -- Deviation config --

    _initDeviationConfig() {
        document.getElementById('btn-apply-deviation').addEventListener('click', () => {
            const mode = document.getElementById('dev-mode').value;
            const reference = document.getElementById('dev-reference').value;
            const select = document.getElementById('dev-targets');
            const targets = Array.from(select.selectedOptions).map(o => o.value);
            const showViz = document.getElementById('dev-show-viz').checked;

            this._ws.send({
                type: 'set_deviation_config',
                config: { mode, reference, targets, show_map_visualization: showViz },
            });
        });
    }

    _updateDeviationSelectors() {
        const names = Object.keys(this._subscriptionConfigs);

        const refSelect = document.getElementById('dev-reference');
        const prevRef = refSelect.value;
        refSelect.innerHTML = '<option value="user_path">User Path</option>';
        for (const n of names) {
            refSelect.innerHTML += `<option value="${n}">${n}</option>`;
        }
        if (prevRef) refSelect.value = prevRef;

        const tgtSelect = document.getElementById('dev-targets');
        tgtSelect.innerHTML = '';
        for (const n of names) {
            tgtSelect.innerHTML += `<option value="${n}">${n}</option>`;
        }
    }

    updateDeviationMetrics(comparisons) {
        const container = document.getElementById('deviation-metrics');
        if (!comparisons || comparisons.length === 0) {
            container.innerHTML = '<p style="color:#999;font-size:12px">No deviation data</p>';
            return;
        }
        let html = '<table><thead><tr><th>Target</th><th>Max (m)</th><th>Mean (m)</th><th>Len Diff (m)</th></tr></thead><tbody>';
        for (const c of comparisons) {
            html += `<tr>
                <td>${c.target}</td>
                <td>${c.max_spatial_deviation_m.toFixed(1)}</td>
                <td>${c.mean_spatial_deviation_m.toFixed(1)}</td>
                <td>${c.path_length_diff_m.toFixed(1)}</td>
            </tr>`;
        }
        html += '</tbody></table>';
        container.innerHTML = html;
    }

    // -- Publish config --

    _initPublishConfig() {
        document.getElementById('btn-apply-config').addEventListener('click', () => {
            this._ws.send({
                type: 'set_publish_config',
                config: {
                    path_topic: document.getElementById('cfg-path-topic').value,
                    path_rate_hz: parseFloat(document.getElementById('cfg-path-rate').value),
                    path_enabled: document.getElementById('cfg-path-enabled').checked,
                    nav_path_enabled: document.getElementById('cfg-nav-enabled').checked,
                    nav_path_topic: document.getElementById('cfg-nav-topic').value,
                    env_topic: document.getElementById('cfg-env-topic').value,
                    env_enabled: document.getElementById('cfg-env-enabled').checked,
                },
            });
        });
    }

    // -- Helpers --

    _isoToLocal(iso) {
        if (!iso) return '';
        try {
            const d = new Date(iso);
            // Format as datetime-local value
            const pad = n => String(n).padStart(2, '0');
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        } catch {
            return '';
        }
    }
}
