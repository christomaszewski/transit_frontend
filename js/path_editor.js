/**
 * Path editor — waypoint placement, drag, edit on the Cesium globe.
 */

export class PathEditor {
    constructor(globe, wsClient) {
        this._globe = globe;
        this._ws = wsClient;
        this._entities = [];       // Cesium entity refs for waypoints
        this._pathLine = null;     // Polyline entity
        this._altLines = [];       // Altitude drop lines
        this._dragIndex = -1;      // Currently dragged waypoint index
        this._dragging = false;
        this._handler = null;
    }

    /** Set up click/drag handlers. Call after globe.init(). */
    init() {
        this._handler = new Cesium.ScreenSpaceEventHandler(this._globe.viewer.scene.canvas);
    }

    /** Enable path-mode click handlers. */
    activate() {
        if (!this._handler) return;

        this._handler.setInputAction((click) => {
            const pos = this._globe.pickPosition(click.position);
            if (pos) {
                this._ws.send({
                    type: 'add_waypoint',
                    lat: pos.lat,
                    lon: pos.lon,
                    alt: 0.0,
                    index: null,
                });
            }
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

        this._setupDrag();
    }

    /** Disable path-mode click handlers. */
    deactivate() {
        if (!this._handler) return;
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this._removeDrag();
    }

    /** Enable select-mode drag only (no click-to-add). */
    activateSelectMode() {
        this._setupDrag();
    }

    deactivateSelectMode() {
        this._removeDrag();
    }

    /** Update globe entities from state. */
    updateFromState(pathState) {
        const viewer = this._globe.viewer;
        if (!viewer) return;

        // Remove old entities
        for (const e of this._entities) viewer.entities.remove(e);
        this._entities = [];
        for (const e of this._altLines) viewer.entities.remove(e);
        this._altLines = [];
        if (this._pathLine) { viewer.entities.remove(this._pathLine); this._pathLine = null; }

        const waypoints = pathState.waypoints || [];
        if (waypoints.length === 0) return;

        const positions = [];

        for (let i = 0; i < waypoints.length; i++) {
            const wp = waypoints[i];
            const pos = Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, wp.alt);
            positions.push(pos);

            // Waypoint marker
            const entity = viewer.entities.add({
                position: pos,
                point: {
                    pixelSize: 12,
                    color: Cesium.Color.fromCssColorString('#e94560'),
                    outlineColor: Cesium.Color.WHITE,
                    outlineWidth: 2,
                    heightReference: wp.alt > 0
                        ? Cesium.HeightReference.NONE
                        : Cesium.HeightReference.CLAMP_TO_GROUND,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                label: {
                    text: String(i),
                    font: '12px sans-serif',
                    fillColor: Cesium.Color.WHITE,
                    outlineColor: Cesium.Color.BLACK,
                    outlineWidth: 2,
                    style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                    pixelOffset: new Cesium.Cartesian2(0, -16),
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                _transitType: 'waypoint',
                _transitIndex: i,
            });
            this._entities.push(entity);

            // Altitude line (surface to waypoint) for elevated waypoints
            if (wp.alt > 0) {
                const surfacePos = Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, 0);
                const altLine = viewer.entities.add({
                    polyline: {
                        positions: [surfacePos, pos],
                        width: 1,
                        material: new Cesium.PolylineDashMaterialProperty({
                            color: Cesium.Color.fromCssColorString('#e94560').withAlpha(0.5),
                        }),
                    },
                });
                this._altLines.push(altLine);
            }
        }

        // Path line
        if (positions.length >= 2) {
            this._pathLine = viewer.entities.add({
                polyline: {
                    positions: positions,
                    width: 3,
                    material: Cesium.Color.fromCssColorString('#e94560'),
                    clampToGround: positions.every((_, i) =>
                        waypoints[i] && waypoints[i].alt === 0
                    ),
                },
            });
        }
    }

    _setupDrag() {
        if (!this._handler) return;

        this._handler.setInputAction((click) => {
            const entity = this._globe.pickEntity(click.position);
            if (entity && entity._transitType === 'waypoint') {
                this._dragIndex = entity._transitIndex;
                this._dragging = true;
                this._globe.viewer.scene.screenSpaceCameraController.enableRotate = false;
                this._globe.viewer.scene.screenSpaceCameraController.enableTranslate = false;
            }
        }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

        this._handler.setInputAction((movement) => {
            if (!this._dragging || this._dragIndex < 0) return;
            const pos = this._globe.pickPosition(movement.endPosition);
            if (!pos) return;
            // Live visual feedback — update entity position directly
            const entity = this._entities[this._dragIndex];
            if (entity) {
                entity.position = Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, 0);
            }
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

        this._handler.setInputAction((click) => {
            if (this._dragging && this._dragIndex >= 0) {
                const pos = this._globe.pickPosition(click.position);
                if (pos) {
                    this._ws.send({
                        type: 'move_waypoint',
                        index: this._dragIndex,
                        lat: pos.lat,
                        lon: pos.lon,
                    });
                }
                this._dragging = false;
                this._dragIndex = -1;
                this._globe.viewer.scene.screenSpaceCameraController.enableRotate = true;
                this._globe.viewer.scene.screenSpaceCameraController.enableTranslate = true;
            }
        }, Cesium.ScreenSpaceEventType.LEFT_UP);
    }

    _removeDrag() {
        if (!this._handler) return;
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOWN);
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_UP);
    }
}
