export function classifyDemand(
  kwh: number,
  elevatedThreshold = 0.65,
  criticalThreshold = 0.85
): { label: 'Normal' | 'Elevated' | 'Critical'; color: string; textClass: string } {
  if (kwh >= criticalThreshold) {
    return {
      label: 'Critical',
      color: '#dc2626',
      textClass: 'text-red-600 dark:text-red-400',
    };
  }
  if (kwh >= elevatedThreshold) {
    return {
      label: 'Elevated',
      color: '#d97706',
      textClass: 'text-amber-600 dark:text-amber-400',
    };
  }
  return {
    label: 'Normal',
    color: '#16a34a',
    textClass: 'text-emerald-600 dark:text-emerald-400',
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
