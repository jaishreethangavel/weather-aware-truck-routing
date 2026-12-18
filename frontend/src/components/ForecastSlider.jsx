import React, { useEffect, useState } from 'react';
import { Clock, Play, Pause, RotateCcw } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';

export default function ForecastSlider({
  departureTimeIso,
  offsetHours,
  onChangeOffset,
}) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      onChangeOffset((prev) => {
        if (prev >= 48) {
          setPlaying(false);
          return 48;
        }
        return prev + 1;
      });
    }, 450);
    return () => clearInterval(timer);
  }, [playing, onChangeOffset]);

  const effectiveDepartureIso = departureTimeIso
    ? new Date(
        new Date(departureTimeIso).getTime() + offsetHours * 3600 * 1000
      ).toISOString()
    : null;

  return (
    <div className="bg-navy-900 text-white rounded-2xl p-4 sm:p-5 border border-navy-700 shadow-md">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-teal-400" />
            <h3 className="text-sm sm:text-base font-bold">
              48-Hour Departure &amp; Corridor Forecast Slider
            </h3>
          </div>
          <p className="text-xs text-slate-300 mt-0.5">
            Slide to shift dispatch timing (+0h to +48h) and watch checkpoint risks, route scores, and the map heatmap update live.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white transition-colors"
          >
            {playing ? (
              <>
                <Pause className="w-3.5 h-3.5" /> Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" /> Animate 48h
              </>
            )}
          </button>

          {offsetHours > 0 && (
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                onChangeOffset(0);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-navy-800 hover:bg-navy-700 text-slate-200 border border-navy-700 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="w-24 shrink-0">
          <div className="text-xs text-slate-400">Forecast Hour</div>
          <div className="text-lg font-extrabold text-teal-400">
            +{offsetHours}h
          </div>
        </div>

        <div className="flex-1">
          <input
            type="range"
            min={0}
            max={48}
            step={1}
            value={offsetHours}
            aria-label="48-hour forecast offset slider"
            onChange={(e) => {
              setPlaying(false);
              onChangeOffset(Number(e.target.value));
            }}
            className="w-full forecast-slider"
          />
          <div className="flex justify-between text-[10px] text-slate-400 mt-1.5 font-medium">
            <span>+0h (Planned)</span>
            <span>+12h</span>
            <span>+24h</span>
            <span>+36h</span>
            <span>+48h</span>
          </div>
        </div>

        <div className="hidden md:block text-right shrink-0 min-w-[155px]">
          <div className="text-xs text-slate-400">Simulated Departure</div>
          <div className="text-xs font-semibold text-white mt-0.5">
            {formatDateTime(effectiveDepartureIso)}
          </div>
        </div>
      </div>
    </div>
  );
}
