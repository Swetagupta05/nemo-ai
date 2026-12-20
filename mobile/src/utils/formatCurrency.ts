export function formatMoney(amount: number, currency = 'INR', compact = false): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;

  if (compact && abs >= 100000) {
    const lakhs = (Math.round((abs / 100000) * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
    return `${sign}${symbol}${lakhs}L`;
  }
  if (compact && abs >= 1000) {
    const thousands = (Math.round((abs / 1000) * 10) / 10).toFixed(1).replace(/\.0$/, '');
    return `${sign}${symbol}${thousands}k`;
  }

  return `${sign}${symbol}${Math.round(abs).toLocaleString('en-IN')}`;
}

export function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}
