export function classifyDemand(
  kwh: number,
  elevatedThreshold = 0.65,
  criticalThreshold = 0.85
): { label: 'Normal' | 'Elevated' | 'Critical'; color: string; badgeClass: string } {
  if (kwh >= criticalThreshold) {
    return {
      label: 'Critical',
      color: '#EF4444',
      badgeClass: 'bg-red-500/15 text-red-400 border-red-500/30',
    };
  }
  if (kwh >= elevatedThreshold) {
    return {
      label: 'Elevated',
      color: '#F59E0B',
      badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    };
  }
  return {
    label: 'Normal',
    color: '#22C55E',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  };
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = row[h];
          const str = val === null || val === undefined ? '' : String(val);
          return str.includes(',') || str.includes('"') || str.includes('\n')
            ? `"${str.replace(/"/g, '""')}"`
            : str;
        })
        .join(',')
    ),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
