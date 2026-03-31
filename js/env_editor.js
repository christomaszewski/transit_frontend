/**
 * Environment editor — obstacle and keepout zone interaction on the Cesium globe.
 */

export class EnvEditor {
    constructor(globe, wsClient) {
        this._globe = globe;
        this._ws = wsClient;
        this._obsEntities = {};    // id -> entity
        this._kozEntities = {};    // id -> { polygon, vertices[] }
        this._handler = null;
        this._keepoutVertices = []; // Temp vertices while drawing a keepout zone
        this._keepoutPreview = null;
        this._dragTarget = null;   // { type: 'obstacle'|'keepout_vertex', id, vertexIndex? }
        this._dragging = false;
    }

    init() {
        this._handler = new Cesium.ScreenSpaceEventHandler(this._globe.viewer.scene.canvas);
    }

    // -- Obstacle mode --

    activateObstacleMode() {
        if (!this._handler) return;
        this._handler.setInputAction((click) => {
            const pos = this._globe.pickPosition(click.position);
            if (pos) {
                this._ws.send({
                    type: 'add_obstacle',
                    lat: pos.lat,
                    lon: pos.lon,
                    radius: 100.0,
                });
            }
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this._setupDrag();
    }

    deactivateObstacleMode() {
        if (!this._handler) return;
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this._removeDrag();
    }

    // -- Keepout mode --

    activateKeepoutMode() {
        if (!this._handler) return;
        this._keepoutVertices = [];

        this._handler.setInputAction((click) => {
            const pos = this._globe.pickPosition(click.position);
            if (pos) {
                this._keepoutVertices.push({ lat: pos.lat, lon: pos.lon });
                this._updateKeepoutPreview();
            }
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

        this._handler.setInputAction((_click) => {
            // Double-click closes the polygon
            if (this._keepoutVertices.length >= 3) {
                this._ws.send({
                    type: 'add_keepout_zone',
                    vertices: [...this._keepoutVertices],
                });
                this._keepoutVertices = [];
                this._clearKeepoutPreview();
            }
        }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    }

    deactivateKeepoutMode() {
        if (!this._handler) return;
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
        this._keepoutVertices = [];
        this._clearKeepoutPreview();
    }

    // -- Select mode drag --

    activateSelectMode() {
        this._setupDrag();
    }

    deactivateSelectMode() {
        this._removeDrag();
    }

    // -- State update --

    updateFromState(envState) {
        const viewer = this._globe.viewer;
        if (!viewer) return;

        // Update obstacles
        const currentObsIds = new Set();
        for (const obs of (envState.obstacles || [])) {
            currentObsIds.add(obs.id);
            if (this._obsEntities[obs.id]) {
                // Update position and radius
                const entity = this._obsEntities[obs.id];
                entity.position = Cesium.Cartesian3.fromDegrees(obs.lon, obs.lat, 0);
                entity.ellipse.semiMajorAxis = obs.radius;
                entity.ellipse.semiMinorAxis = obs.radius;
            } else {
                // Create new
                const entity = viewer.entities.add({
                    position: Cesium.Cartesian3.fromDegrees(obs.lon, obs.lat, 0),
                    ellipse: {
                        semiMajorAxis: obs.radius,
                        semiMinorAxis: obs.radius,
                        material: Cesium.Color.RED.withAlpha(0.3),
                        outline: true,
                        outlineColor: Cesium.Color.RED,
                        outlineWidth: 2,
                        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                    },
                    label: {
                        text: obs.id,
                        font: '11px sans-serif',
                        fillColor: Cesium.Color.WHITE,
                        showBackground: true,
                        backgroundColor: Cesium.Color.BLACK.withAlpha(0.6),
                        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                        pixelOffset: new Cesium.Cartesian2(0, -10),
                        show: false, // shown on hover via select mode
                        disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    },
                    _transitType: 'obstacle',
                    _transitId: obs.id,
                });
                this._obsEntities[obs.id] = entity;
            }
        }
        // Remove stale
        for (const id of Object.keys(this._obsEntities)) {
            if (!currentObsIds.has(id)) {
                viewer.entities.remove(this._obsEntities[id]);
                delete this._obsEntities[id];
            }
        }

        // Update keepout zones
        const currentKozIds = new Set();
        for (const koz of (envState.keepout_zones || [])) {
            currentKozIds.add(koz.id);
            const positions = koz.vertices.map(v =>
                Cesium.Cartesian3.fromDegrees(v.lon, v.lat, 0)
            );

            if (this._kozEntities[koz.id]) {
                // Update
                const entry = this._kozEntities[koz.id];
                entry.polygon.polygon.hierarchy = new Cesium.PolygonHierarchy(positions);
                // Update vertex markers
                for (const ve of entry.vertexEntities) viewer.entities.remove(ve);
                entry.vertexEntities = this._createVertexEntities(koz, positions);
            } else {
                // Create
                const polygon = viewer.entities.add({
                    polygon: {
                        hierarchy: new Cesium.PolygonHierarchy(positions),
                        material: Cesium.Color.ORANGE.withAlpha(0.2),
                        outline: true,
                        outlineColor: Cesium.Color.ORANGE,
                        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                    },
                    _transitType: 'keepout_zone',
                    _transitId: koz.id,
                });
                const vertexEntities = this._createVertexEntities(koz, positions);
                this._kozEntities[koz.id] = { polygon, vertexEntities };
            }
        }
        // Remove stale
        for (const id of Object.keys(this._kozEntities)) {
            if (!currentKozIds.has(id)) {
                const entry = this._kozEntities[id];
                viewer.entities.remove(entry.polygon);
                for (const ve of entry.vertexEntities) viewer.entities.remove(ve);
                delete this._kozEntities[id];
            }
        }
    }

    _createVertexEntities(koz, positions) {
        const viewer = this._globe.viewer;
        const entities = [];
        for (let i = 0; i < positions.length; i++) {
            const ve = viewer.entities.add({
                position: positions[i],
                point: {
                    pixelSize: 8,
                    color: Cesium.Color.ORANGE,
                    outlineColor: Cesium.Color.WHITE,
                    outlineWidth: 1,
                    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                _transitType: 'keepout_vertex',
                _transitId: koz.id,
                _transitVertexIndex: i,
            });
            entities.push(ve);
        }
        return entities;
    }

    _updateKeepoutPreview() {
        this._clearKeepoutPreview();
        if (this._keepoutVertices.length < 2) return;
        const positions = this._keepoutVertices.map(v =>
            Cesium.Cartesian3.fromDegrees(v.lon, v.lat, 0)
        );
        this._keepoutPreview = this._globe.viewer.entities.add({
            polyline: {
                positions: [...positions, positions[0]], // close loop
                width: 2,
                material: new Cesium.PolylineDashMaterialProperty({
                    color: Cesium.Color.ORANGE.withAlpha(0.7),
                }),
                clampToGround: true,
            },
        });
    }

    _clearKeepoutPreview() {
        if (this._keepoutPreview) {
            this._globe.viewer.entities.remove(this._keepoutPreview);
            this._keepoutPreview = null;
        }
    }

    _setupDrag() {
        if (!this._handler) return;

        this._handler.setInputAction((click) => {
            const entity = this._globe.pickEntity(click.position);
            if (!entity) return;

            if (entity._transitType === 'obstacle') {
                this._dragTarget = { type: 'obstacle', id: entity._transitId };
                this._dragging = true;
            } else if (entity._transitType === 'keepout_vertex') {
                this._dragTarget = {
                    type: 'keepout_vertex',
                    id: entity._transitId,
                    vertexIndex: entity._transitVertexIndex,
                };
                this._dragging = true;
            }

            if (this._dragging) {
                this._globe.viewer.scene.screenSpaceCameraController.enableRotate = false;
                this._globe.viewer.scene.screenSpaceCameraController.enableTranslate = false;
            }
        }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

        this._handler.setInputAction((movement) => {
            if (!this._dragging || !this._dragTarget) return;
            const pos = this._globe.pickPosition(movement.endPosition);
            if (!pos) return;

            if (this._dragTarget.type === 'obstacle') {
                const entity = this._obsEntities[this._dragTarget.id];
                if (entity) {
                    entity.position = Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, 0);
                }
            }
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

        this._handler.setInputAction((click) => {
            if (!this._dragging || !this._dragTarget) return;
            const pos = this._globe.pickPosition(click.position);

            if (pos) {
                if (this._dragTarget.type === 'obstacle') {
                    this._ws.send({
                        type: 'move_obstacle',
                        id: this._dragTarget.id,
                        lat: pos.lat,
                        lon: pos.lon,
                    });
                } else if (this._dragTarget.type === 'keepout_vertex') {
                    this._ws.send({
                        type: 'move_keepout_vertex',
                        zone_id: this._dragTarget.id,
                        vertex_index: this._dragTarget.vertexIndex,
                        lat: pos.lat,
                        lon: pos.lon,
                    });
                }
            }

            this._dragging = false;
            this._dragTarget = null;
            this._globe.viewer.scene.screenSpaceCameraController.enableRotate = true;
            this._globe.viewer.scene.screenSpaceCameraController.enableTranslate = true;
        }, Cesium.ScreenSpaceEventType.LEFT_UP);
    }

    _removeDrag() {
        if (!this._handler) return;
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOWN);
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
        this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_UP);
    }
}
