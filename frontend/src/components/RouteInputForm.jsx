import React, { useState } from 'react';
import {
  Navigation,
  Weight,
  Clock,
  Milestone,
  Sparkles,
  Loader2,
  FlaskConical,
  AlertCircle,
} from 'lucide-react';
import LocationAutocomplete from './LocationAutocomplete';

const PRESETS = [
  {
    label: 'Chicago → Des Moines',
    origin: { name: 'Chicago, Illinois, USA', lat: 41.8781, lon: -87.6298 },
    destination: { name: 'Des Moines, Iowa, USA', lat: 41.5868, lon: -93.625 },
  },
  {
    label: 'Denver → Cheyenne',
    origin: { name: 'Denver, Colorado, USA', lat: 39.7392, lon: -104.9903 },
    destination: { name: 'Cheyenne, Wyoming, USA', lat: 41.14, lon: -104.8202 },
  },
  {
    label: 'Dallas → Memphis',
    origin: { name: 'Dallas, Texas, USA', lat: 32.7767, lon: -96.797 },
    destination: { name: 'Memphis, Tennessee, USA', lat: 35.1495, lon: -90.049 },
  },
];

function getDefaultLocalDateTime() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function RouteInputForm({ onSubmit, loading }) {
  const [origin, setOrigin] = useState({ name: '', lat: null, lon: null });
  const [destination, setDestination] = useState({ name: '', lat: null, lon: null });
  const [departureLocal, setDepartureLocal] = useState(getDefaultLocalDateTime);
  const [truckLoadLb, setTruckLoadLb] = useState('35000');
  const [intervalMiles, setIntervalMiles] = useState(25);
  const [demoMode, setDemoMode] = useState(false);
  const [errors, setErrors] = useState({});

  const applyPreset = (preset) => {
    setOrigin(preset.origin);
    setDestination(preset.destination);
    setErrors((prev) => ({ ...prev, origin: undefined, destination: undefined }));
  };

  const validate = () => {
    const nextErrors = {};
    if (!origin.name || origin.name.trim().length < 2) {
      nextErrors.origin = 'Please enter or select a starting location.';
    }
    if (!destination.name || destination.name.trim().length < 2) {
      nextErrors.destination = 'Please enter or select a destination.';
    }
    if (
      origin.name &&
      destination.name &&
      origin.name.trim().toLowerCase() === destination.name.trim().toLowerCase()
    ) {
      nextErrors.destination = 'Destination must be different from origin.';
    }
    if (!departureLocal) {
      nextErrors.departureTime = 'Departure date and time are required.';
    } else if (Number.isNaN(new Date(departureLocal).getTime())) {
      nextErrors.departureTime = 'Please enter a valid departure date and time.';
    }

    const loadVal = Number(truckLoadLb);
    if (truckLoadLb === '' || Number.isNaN(loadVal)) {
      nextErrors.truckLoadLb = 'Truck load weight is required.';
    } else if (loadVal < 0 || loadVal > 200000) {
      nextErrors.truckLoadLb = 'Truck load must be between 0 and 200,000 lb.';
    }

    if (![10, 25, 50].includes(Number(intervalMiles))) {
      nextErrors.intervalMiles = 'Select a valid checkpoint interval (10, 25, or 50 miles).';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const isoTime = new Date(departureLocal).toISOString();
    onSubmit({
      origin,
      destination,
      departure_time: isoTime,
      truck_load_lb: Number(truckLoadLb),
      checkpoint_interval_miles: Number(intervalMiles),
      demo_mode: demoMode,
    });
  };

  const numericLoad = Number(truckLoadLb) || 0;

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-navy-900 flex items-center gap-2">
            <Navigation className="w-5 h-5 text-teal-600" />
            Dispatch &amp; Corridor Parameters
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Evaluate 3 alternative highway corridors against arrival-time forecasts and load rules.
          </p>
        </div>

        {/* Quick Freight Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Quick Corridors:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-teal-50 hover:text-teal-700 text-slate-700 border border-slate-200 transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <LocationAutocomplete
            id="origin-input"
            label="Origin"
            placeholder="Search city or hub (e.g. Chicago, IL)"
            value={origin}
            onChange={(val) => {
              setOrigin(val);
              if (errors.origin) setErrors((e) => ({ ...e, origin: undefined }));
            }}
            demoMode={demoMode}
            error={errors.origin}
          />

          <LocationAutocomplete
            id="destination-input"
            label="Destination"
            placeholder="Search city or hub (e.g. Des Moines, IA)"
            value={destination}
            onChange={(val) => {
              setDestination(val);
              if (errors.destination) setErrors((e) => ({ ...e, destination: undefined }));
            }}
            demoMode={demoMode}
            error={errors.destination}
          />

          {/* Departure Date & Time */}
          <div>
            <label
              htmlFor="departure-input"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
            >
              Departure Date &amp; Time
            </label>
            <div className="relative">
              <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="departure-input"
                type="datetime-local"
                value={departureLocal}
                onChange={(e) => {
                  setDepartureLocal(e.target.value);
                  if (errors.departureTime)
                    setErrors((prev) => ({ ...prev, departureTime: undefined }));
                }}
                className={`w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border bg-white text-slate-900 focus:outline-none focus:ring-2 transition-shadow ${
                  errors.departureTime
                    ? 'border-red-400 focus:ring-red-500/20'
                    : 'border-slate-200 focus:ring-teal-500/20 focus:border-teal-600'
                }`}
              />
            </div>
            {errors.departureTime && (
              <p className="mt-1 text-xs text-red-600 font-medium">{errors.departureTime}</p>
            )}
          </div>

          {/* Truck Load Weight */}
          <div>
            <label
              htmlFor="load-input"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5"
            >
              Truck Load Weight (lb)
            </label>
            <div className="relative">
              <Weight className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="load-input"
                type="number"
                min="0"
                max="200000"
                step="500"
                value={truckLoadLb}
                onChange={(e) => {
                  setTruckLoadLb(e.target.value);
                  if (errors.truckLoadLb)
                    setErrors((prev) => ({ ...prev, truckLoadLb: undefined }));
                }}
                placeholder="e.g. 38000"
                className={`w-full pl-9 pr-10 py-2.5 text-sm rounded-xl border bg-white text-slate-900 focus:outline-none focus:ring-2 transition-shadow ${
                  errors.truckLoadLb
                    ? 'border-red-400 focus:ring-red-500/20'
                    : 'border-slate-200 focus:ring-teal-500/20 focus:border-teal-600'
                }`}
              />
              <span className="text-xs font-semibold text-slate-400 absolute right-3 top-1/2 -translate-y-1/2">
                lb
              </span>
            </div>
            {errors.truckLoadLb ? (
              <p className="mt-1 text-xs text-red-600 font-medium">{errors.truckLoadLb}</p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-500">
                {numericLoad > 40000
                  ? 'Active rule: >40k lb escalates 35–44 mph wind to Severe & 45–54 mph to No Travel.'
                  : numericLoad > 30000
                  ? 'Active rule: >30k lb escalates 45–54 mph wind to No Travel.'
                  : 'Standard wind thresholds apply (≥55 mph = No Travel).'}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Controls Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-4">
            {/* Checkpoint Interval */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
                <Milestone className="w-4 h-4 text-teal-600" />
                Checkpoint Interval:
              </span>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                {[10, 25, 50].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setIntervalMiles(val)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      intervalMiles === val
                        ? 'bg-navy-900 text-white shadow-sm'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    {val} mi
                  </button>
                ))}
              </div>
            </div>

            {/* Live vs Demo Mode Toggle */}
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={demoMode}
                onChange={(e) => setDemoMode(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                Simulated Storm Demo Mode
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-teal-600 to-sky-600 hover:from-teal-500 hover:to-sky-500 shadow-md shadow-teal-600/20 disabled:opacity-60 disabled:cursor-not-allowed transition-all"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Evaluating Corridors...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Find Safest Routes
              </>
            )}
          </button>
        </div>

        {demoMode && (
          <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Demo Mode Active:</strong> Uses deterministic simulated severe-weather corridors
              so you can test High, Severe, and No-Travel load rules even when live weather is clear.
            </span>
          </div>
        )}
      </form>
    </section>
  );
}
