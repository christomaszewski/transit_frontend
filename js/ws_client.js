/**
 * WebSocket client — connection management and message dispatch.
 */

export class WSClient {
    constructor() {
        this._ws = null;
        this._handlers = {};
        this._connected = false;
        this._reconnectDelay = 1000;
        this._url = '';
    }

    /** Register a handler for a message type. */
    on(type, handler) {
        if (!this._handlers[type]) this._handlers[type] = [];
        this._handlers[type].push(handler);
    }

    /** Connect to WS server. */
    connect(url) {
        this._url = url || `ws://${location.hostname}:8765`;
        this._doConnect();
    }

    /** Send a command to the backend. */
    send(msg) {
        if (this._ws && this._ws.readyState === WebSocket.OPEN) {
            this._ws.send(JSON.stringify(msg));
        }
    }

    get connected() { return this._connected; }

    _doConnect() {
        try {
            this._ws = new WebSocket(this._url);
        } catch (_e) {
            this._scheduleReconnect();
            return;
        }

        this._ws.onopen = () => {
            this._connected = true;
            this._reconnectDelay = 1000;
            this._dispatch('_connected', {});
        };

        this._ws.onclose = () => {
            this._connected = false;
            this._dispatch('_disconnected', {});
            this._scheduleReconnect();
        };

        this._ws.onerror = () => {
            // onclose will fire after this
        };

        this._ws.onmessage = (event) => {
            try {
                const msg = JSON.parse(event.data);
                this._dispatch(msg.type, msg);
            } catch (e) {
                console.error('WS parse error:', e);
            }
        };
    }

    _scheduleReconnect() {
        setTimeout(() => {
            if (!this._connected) this._doConnect();
        }, this._reconnectDelay);
        this._reconnectDelay = Math.min(this._reconnectDelay * 1.5, 10000);
    }

    _dispatch(type, msg) {
        const handlers = this._handlers[type];
        if (handlers) {
            for (const h of handlers) h(msg);
        }
    }
}
