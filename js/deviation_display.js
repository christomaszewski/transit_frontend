/**
 * Deviation visualization on the globe — bands between paths and temporal markers.
 */

export class DeviationDisplay {
    constructor(globe) {
        this._globe = globe;
        this._entities = [];
        this._visible = true;
    }

    /** Update deviation visualization from deviation_update data. */
    update(comparisons, userWaypoints, _subscriptionData) {
        this.clear();
        if (!this._visible || !comparisons || comparisons.length === 0) return;

        const viewer = this._globe.viewer;
        if (!viewer) return;

        for (const comp of comparisons) {
            // Temporal deviation markers at user waypoints
            if (comp.reference === 'user_path' && comp.temporal_deviations) {
                for (const td of comp.temporal_deviations) {
                    const idx = td.waypoint_index;
                    if (idx >= 0 && idx < userWaypoints.length) {
                        const wp = userWaypoints[idx];
                        const sign = td.ahead_behind_s >= 0 ? '+' : '';
                        const text = `${sign}${td.ahead_behind_s.toFixed(1)}s`;
                        const color = td.ahead_behind_s > 0
                            ? Cesium.Color.RED
                            : td.ahead_behind_s < 0
                                ? Cesium.Color.CYAN
                                : Cesium.Color.WHITE;

                        const entity = viewer.entities.add({
                            position: Cesium.Cartesian3.fromDegrees(wp.lon, wp.lat, (wp.alt || 0) + 5),
                            label: {
                                text: `${comp.target}\n${text}`,
                                font: '11px sans-serif',
                                fillColor: color,
                                outlineColor: Cesium.Color.BLACK,
                                outlineWidth: 2,
                                style: Cesium.LabelStyle.FILL_AND_OUTLINE,
                                verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                                pixelOffset: new Cesium.Cartesian2(15, -20),
                                showBackground: true,
                                backgroundColor: Cesium.Color.BLACK.withAlpha(0.7),
                                disableDepthTestDistance: Number.POSITIVE_INFINITY,
                            },
                        });
                        this._entities.push(entity);
                    }
                }
            }
        }
    }

    clear() {
        const viewer = this._globe.viewer;
        if (!viewer) return;
        for (const e of this._entities) viewer.entities.remove(e);
        this._entities = [];
    }

    setVisible(visible) {
        this._visible = visible;
        if (!visible) this.clear();
    }
}
