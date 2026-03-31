/**
 * Cesium globe management — viewer init, camera modes, 2D/3D toggle.
 */

export class Globe {
    constructor(containerId) {
        this._containerId = containerId;
        this.viewer = null;
        this._is3D = true;
    }

    /** Initialize the Cesium viewer. Call after receiving cesium_config. */
    init(config) {
        if (config.ion_token) {
            Cesium.Ion.defaultAccessToken = config.ion_token;
        }

        const viewerOptions = {
            animation: false,
            baseLayerPicker: false,
            fullscreenButton: false,
            geocoder: false,
            homeButton: false,
            infoBox: false,
            sceneModePicker: false,
            selectionIndicator: false,
            timeline: false,
            navigationHelpButton: false,
            scene3DOnly: false,
            creditContainer: document.createElement('div'), // hide credits
        };

        if (config.tile_provider === 'local' && config.tile_url) {
            viewerOptions.baseLayer = new Cesium.ImageryLayer(
                new Cesium.UrlTemplateImageryProvider({ url: config.tile_url })
            );
        }

        this.viewer = new Cesium.Viewer(this._containerId, viewerOptions);
        this.viewer.scene.globe.enableLighting = false;
        this.viewer.scene.screenSpaceCameraController.enableTilt = true;

        // Default camera position
        this.viewer.camera.setView({
            destination: Cesium.Cartesian3.fromDegrees(-84.55, 33.95, 50000),
        });
    }

    /** Toggle between 3D and 2D scene modes. Returns new mode label. */
    toggle2D3D() {
        if (this._is3D) {
            this.viewer.scene.mode = Cesium.SceneMode.SCENE2D;
            this._is3D = false;
            return '2D';
        } else {
            this.viewer.scene.mode = Cesium.SceneMode.SCENE3D;
            this._is3D = true;
            return '3D';
        }
    }

    get is3D() { return this._is3D; }

    /** Get lat/lon/alt from a screen position. */
    pickPosition(windowPosition) {
        const ellipsoid = this.viewer.scene.globe.ellipsoid;
        const cartesian = this.viewer.camera.pickEllipsoid(windowPosition, ellipsoid);
        if (!cartesian) return null;
        const carto = Cesium.Cartographic.fromCartesian(cartesian);
        return {
            lat: Cesium.Math.toDegrees(carto.latitude),
            lon: Cesium.Math.toDegrees(carto.longitude),
            alt: carto.height,
        };
    }

    /** Pick an entity at a screen position. */
    pickEntity(windowPosition) {
        const picked = this.viewer.scene.pick(windowPosition);
        if (Cesium.defined(picked) && Cesium.defined(picked.id)) {
            return picked.id;
        }
        return null;
    }

    /** Fly to a geographic location. */
    flyTo(lat, lon, alt) {
        this.viewer.camera.flyTo({
            destination: Cesium.Cartesian3.fromDegrees(lon, lat, alt || 50000),
            duration: 1.0,
        });
    }
}
