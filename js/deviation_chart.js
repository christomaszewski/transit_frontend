/**
 * Temporal deviation chart — canvas-based timeline of ahead/behind per waypoint.
 */

export class DeviationChart {
    constructor(canvasId) {
        this._canvas = document.getElementById(canvasId);
        this._ctx = this._canvas ? this._canvas.getContext('2d') : null;
    }

    /** Draw temporal deviation chart from comparisons data. */
    draw(comparisons) {
        if (!this._ctx) return;
        const ctx = this._ctx;
        const W = this._canvas.width = this._canvas.clientWidth;
        const H = this._canvas.height = this._canvas.clientHeight;

        // Clear
        ctx.fillStyle = '#1a1a2e';
        ctx.fillRect(0, 0, W, H);

        if (!comparisons || comparisons.length === 0) {
            ctx.fillStyle = '#999';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('No deviation data', W / 2, H / 2);
            return;
        }

        const padding = { top: 20, right: 20, bottom: 30, left: 50 };
        const plotW = W - padding.left - padding.right;
        const plotH = H - padding.top - padding.bottom;

        // Determine data range
        let maxIndex = 0;
        let maxVal = 1;
        for (const comp of comparisons) {
            const tds = comp.temporal_deviations || [];
            for (const td of tds) {
                maxIndex = Math.max(maxIndex, td.waypoint_index);
                maxVal = Math.max(maxVal, Math.abs(td.ahead_behind_s));
            }
        }

        const xScale = maxIndex > 0 ? plotW / maxIndex : plotW;
        const yScale = plotH / (maxVal * 2);
        const yMid = padding.top + plotH / 2;

        // Grid
        ctx.strokeStyle = '#2a2a4a';
        ctx.lineWidth = 1;
        // Zero line
        ctx.beginPath();
        ctx.moveTo(padding.left, yMid);
        ctx.lineTo(padding.left + plotW, yMid);
        ctx.stroke();

        // Y-axis labels
        ctx.fillStyle = '#999';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`+${maxVal.toFixed(0)}s`, padding.left - 5, padding.top + 4);
        ctx.fillText('0s', padding.left - 5, yMid + 4);
        ctx.fillText(`-${maxVal.toFixed(0)}s`, padding.left - 5, padding.top + plotH + 4);

        // X-axis label
        ctx.textAlign = 'center';
        ctx.fillText('Waypoint Index', padding.left + plotW / 2, H - 5);

        // Axis labels
        ctx.save();
        ctx.translate(12, yMid);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('Behind / Ahead (s)', 0, 0);
        ctx.restore();

        // Draw lines per comparison
        const colors = ['#FF6B35', '#4ade80', '#38bdf8', '#c084fc', '#fb923c'];
        for (let ci = 0; ci < comparisons.length; ci++) {
            const comp = comparisons[ci];
            const tds = comp.temporal_deviations || [];
            if (tds.length === 0) continue;

            ctx.strokeStyle = colors[ci % colors.length];
            ctx.lineWidth = 2;
            ctx.beginPath();

            for (let i = 0; i < tds.length; i++) {
                const x = padding.left + tds[i].waypoint_index * xScale;
                const y = yMid - tds[i].ahead_behind_s * yScale;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            // Dots
            ctx.fillStyle = colors[ci % colors.length];
            for (const td of tds) {
                const x = padding.left + td.waypoint_index * xScale;
                const y = yMid - td.ahead_behind_s * yScale;
                ctx.beginPath();
                ctx.arc(x, y, 3, 0, Math.PI * 2);
                ctx.fill();
            }

            // Legend
            ctx.fillStyle = colors[ci % colors.length];
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(comp.target, padding.left + 5, padding.top + 12 + ci * 14);
        }
    }
}
