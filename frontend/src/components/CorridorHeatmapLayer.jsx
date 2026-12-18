import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

const HEAT_RGBA = {
  Low: ['rgba(34, 197, 94, 0.36)', 'rgba(34, 197, 94, 0.0)'],
  Moderate: ['rgba(250, 204, 21, 0.56)', 'rgba(250, 204, 21, 0.0)'],
  High: ['rgba(249, 115, 22, 0.70)', 'rgba(249, 115, 22, 0.0)'],
  Severe: ['rgba(239, 68, 68, 0.80)', 'rgba(239, 68, 68, 0.0)'],
  'No Travel': ['rgba(127, 29, 29, 0.90)', 'rgba(127, 29, 29, 0.0)'],
  Unknown: ['rgba(148, 163, 184, 0.25)', 'rgba(148, 163, 184, 0.0)'],
};

/**
 * Custom Leaflet Canvas layer rendering a smooth, interactive weather-risk
 * heatmap along the selected truck corridor. Reacts immediately to zoom,
 * pan, route selection, and 0-48 hour forecast slider updates.
 */
export default function CorridorHeatmapLayer({ checkpoints, visible }) {
  const map = useMap();

  useEffect(() => {
    if (!visible || !checkpoints?.length) return undefined;

    const HeatmapCanvasLayer = L.Layer.extend({
      onAdd(leafletMap) {
        this._map = leafletMap;
        const canvas = L.DomUtil.create('canvas', 'leaflet-corridor-heatmap');
        canvas.style.position = 'absolute';
        canvas.style.pointerEvents = 'none';
        canvas.style.zIndex = '350';
        this._canvas = canvas;

        const pane = leafletMap.getPane('overlayPane');
        pane.appendChild(canvas);

        leafletMap.on('moveend zoomend resize viewreset', this._redraw, this);
        this._redraw();
      },

      onRemove(leafletMap) {
        leafletMap.off('moveend zoomend resize viewreset', this._redraw, this);
        if (this._canvas && this._canvas.parentNode) {
          this._canvas.parentNode.removeChild(this._canvas);
        }
      },

      _redraw() {
        const leafletMap = this._map;
        const canvas = this._canvas;
        if (!leafletMap || !canvas) return;

        const size = leafletMap.getSize();
        const topLeft = leafletMap.containerPointToLayerPoint([0, 0]);
        L.DomUtil.setPosition(canvas, topLeft);
        canvas.width = size.x;
        canvas.height = size.y;

        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, size.x, size.y);

        const zoom = leafletMap.getZoom();
        const radius = Math.max(20, Math.min(62, zoom * 4.2));

        // Interpolate extra sub-points between checkpoints for continuous corridor glow
        const points = [];
        for (let i = 0; i < checkpoints.length; i += 1) {
          const curr = checkpoints[i];
          points.push({ lat: curr.lat, lon: curr.lon, risk: curr.overall_risk });

          if (i < checkpoints.length - 1) {
            const next = checkpoints[i + 1];
            const midRisk =
              (curr.risk_score || 1) >= (next.risk_score || 1)
                ? curr.overall_risk
                : next.overall_risk;
            for (const t of [0.33, 0.66]) {
              points.push({
                lat: curr.lat + (next.lat - curr.lat) * t,
                lon: curr.lon + (next.lon - curr.lon) * t,
                risk: midRisk,
              });
            }
          }
        }

        for (const pt of points) {
          const containerPt = leafletMap.latLngToContainerPoint([pt.lat, pt.lon]);
          if (
            containerPt.x < -radius ||
            containerPt.y < -radius ||
            containerPt.x > size.x + radius ||
            containerPt.y > size.y + radius
          ) {
            continue;
          }
          const [innerColor, outerColor] = HEAT_RGBA[pt.risk] || HEAT_RGBA.Unknown;
          const grad = ctx.createRadialGradient(
            containerPt.x,
            containerPt.y,
            2,
            containerPt.x,
            containerPt.y,
            radius
          );
          grad.addColorStop(0, innerColor);
          grad.addColorStop(0.55, innerColor);
          grad.addColorStop(1, outerColor);

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(containerPt.x, containerPt.y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    });

    const layer = new HeatmapCanvasLayer();
    layer.addTo(map);

    return () => {
      map.removeLayer(layer);
    };
  }, [map, checkpoints, visible]);

  return null;
}
