export const money = (n) =>
  `Rs. ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const qty = (n) => Number(n || 0).toLocaleString('en-US');

export const fdate = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export const fdatetime = (d) =>
  d
    ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';

export const today = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

export const PRINT_LABELS = { single: 'Single Side', double: 'Double Side', full: 'Full Bottle Wrap' };
export const EXPENSE_LABELS = {
  delivery: 'Delivery Cost',
  transport: 'Transport Cost',
  return_transport: 'Return Transport Cost',
  replacement_delivery: 'Replacement Delivery Cost',
  other: 'Other Expenses',
};
