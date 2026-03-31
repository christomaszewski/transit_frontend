/**
 * Status bar — cursor coordinates, ROS2 connection health, publish status.
 */

export class StatusBar {
    constructor(globe) {
        this._globe = globe;
        this._cursorEl = document.getElementById('status-cursor');
        this._rosEl = document.getElementById('status-ros');
        this._pubEl = document.getElementById('status-pub');
        this._handler = null;
        this._connected = false;
    }

    init() {
        // Track mouse position over globe
        this._handler = new Cesium.ScreenSpaceEventHandler(this._globe.viewer.scene.canvas);
        this._handler.setInputAction((movement) => {
            const pos = this._globe.pickPosition(movement.endPosition);
            if (pos) {
                this._cursorEl.textContent =
                    `Lat: ${pos.lat.toFixed(5)} Lon: ${pos.lon.toFixed(5)}`;
            }
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    }

    setConnected(connected) {
        this._connected = connected;
        const dot = this._rosEl.querySelector('.status-dot');
        dot.className = 'status-dot ' + (connected ? 'status-dot--ok' : 'status-dot--error');
    }

    updatePublishStatus(publishers) {
        if (!publishers) return;
        const parts = [];
        if (publishers.path && publishers.path.active) {
            parts.push(`Path: ${publishers.path.rate_hz}Hz (${publishers.path.listeners} sub)`);
        }
        if (publishers.nav_path && publishers.nav_path.active) {
            parts.push(`Nav: ${publishers.nav_path.listeners} sub`);
        }
        if (publishers.environment && publishers.environment.active) {
            parts.push(`Env: ${publishers.environment.listeners} sub`);
        }
        this._pubEl.textContent = parts.length > 0 ? parts.join(' | ') : 'Pub: inactive';
    }
}
