export function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(Number(seconds))) return '—';
  const totalMins = Math.round(Number(seconds) / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function formatMiles(miles) {
  if (miles == null || Number.isNaN(Number(miles))) return '—';
  return `${Number(miles).toFixed(1)} mi`;
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatLoad(lb) {
  if (lb == null || Number.isNaN(Number(lb))) return '—';
  return `${Number(lb).toLocaleString()} lb`;
}
