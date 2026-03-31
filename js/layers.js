/**
 * Subscribed path and environment rendering on the globe.
 */

export class Layers {
    constructor(globe) {
        this._globe = globe;
        this._pathLayers = {};  // name -> { entities: [], color, visible }
        this._envLayers = {};   // name -> { entities: [], color, visible }
    }

    /** Update or create a subscribed path layer. */
    updatePath(name, pathData, color, visible) {
        const viewer = this._globe.viewer;
        if (!viewer) return;

        // Remove old entities for this layer
        if (this._pathLayers[name]) {
            for (const e of this._pathLayers[name].entities) {
                viewer.entities.remove(e);
            }
        }

        const entities = [];
        if (!visible) {
            this._pathLayers[name] = { entities, color, visible };
            return;
        }

        const waypoints = pathData.waypoints || [];
        if (waypoints.length === 0) {
            this._pathLayers[name] = { entities, color, visible };
            return;
        }

        const cesiumColor = Cesium.Color.fromCssColorString(color);
        const positions = [];

        for (let i = 0; i < waypoints.length; i++) {
            const wp = waypoints[i];
            const pos = Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, wp.alt || 0);
            positions.push(pos);

            // Small dot at each waypoint
            const dot = viewer.entities.add({
                position: pos,
                point: {
                    pixelSize: 6,
                    color: cesiumColor,
                    outlineColor: Cesium.Color.WHITE,
                    outlineWidth: 1,
                    heightReference: (wp.alt || 0) > 0
                        ? Cesium.HeightReference.NONE
                        : Cesium.HeightReference.CLAMP_TO_GROUND,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                },
                _transitType: 'subscribed_waypoint',
                _transitLayerName: name,
            });
            entities.push(dot);
        }

        if (positions.length >= 2) {
            const line = viewer.entities.add({
                polyline: {
                    positions,
                    width: 2,
                    material: cesiumColor,
                    clampToGround: waypoints.every(wp => (wp.alt || 0) === 0),
                },
                _transitType: 'subscribed_path_line',
                _transitLayerName: name,
            });
            entities.push(line);
        }

        this._pathLayers[name] = { entities, color, visible };
    }

    /** Update or create a subscribed environment layer. */
    updateEnvironment(name, envData, color, visible) {
        const viewer = this._globe.viewer;
        if (!viewer) return;

        if (this._envLayers[name]) {
            for (const e of this._envLayers[name].entities) {
                viewer.entities.remove(e);
            }
        }

        const entities = [];
        if (!visible) {
            this._envLayers[name] = { entities, color, visible };
            return;
        }

        const cesiumColor = Cesium.Color.fromCssColorString(color);

        // Obstacles
        for (const obs of (envData.obstacles || [])) {
            const entity = viewer.entities.add({
                position: Cesium.Cartesian3.fromDegrees(obs.lon, obs.lat, 0),
                ellipse: {
                    semiMajorAxis: obs.radius,
                    semiMinorAxis: obs.radius,
                    material: cesiumColor.withAlpha(0.2),
                    outline: true,
                    outlineColor: cesiumColor,
                    outlineWidth: 1,
                    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                },
            });
            entities.push(entity);
        }

        // Keepout zones
        for (const koz of (envData.keepout_zones || [])) {
            const positions = koz.vertices.map(v =>
                Cesium.Cartesian3.fromDegrees(v.lon, v.lat, 0)
            );
            const entity = viewer.entities.add({
                polygon: {
                    hierarchy: new Cesium.PolygonHierarchy(positions),
                    material: cesiumColor.withAlpha(0.15),
                    outline: true,
                    outlineColor: cesiumColor,
                    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
                },
            });
            entities.push(entity);
        }

        this._envLayers[name] = { entities, color, visible };
    }

    /** Toggle visibility of a layer. */
    setVisibility(name, visible) {
        const layer = this._pathLayers[name] || this._envLayers[name];
        if (!layer) return;
        layer.visible = visible;
        for (const e of layer.entities) {
            e.show = visible;
        }
    }

    /** Remove a layer entirely. */
    remove(name) {
        const viewer = this._globe.viewer;
        for (const store of [this._pathLayers, this._envLayers]) {
            if (store[name]) {
                for (const e of store[name].entities) viewer.entities.remove(e);
                delete store[name];
            }
        }
    }

    /** Get cached path data for a layer. */
    getPathLayer(name) {
        return this._pathLayers[name] || null;
    }
}
