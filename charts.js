/* WaterBiz Charts - Analytics Engine */

const CHART_COLORS = {
  blue:   '#0066ff',
  green:  '#00c896',
  orange: '#ff6b35',
  yellow: '#ffc107',
  purple: '#9c27b0',
  red:    '#ff4757',
  teal:   '#00bcd4',
  pink:   '#e91e63'
};

const chartDefaults = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { labels: { color: '#94a3b8', font: { family: 'Nunito', size: 11 }, boxWidth: 12 } },
    tooltip: {
      backgroundColor: '#1e2d4a',
      titleColor: '#fff',
      bodyColor: '#94a3b8',
      borderColor: '#0066ff33',
      borderWidth: 1,
      padding: 10,
      callbacks: {
        label: ctx => {
          const v = ctx.parsed.y ?? ctx.parsed;
          return ` ₹${typeof v === 'number' ? v.toLocaleString('en-IN') : v}`;
        }
      }
    }
  },
  scales: {
    x: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { color: '#1e2d4a' } },
    y: { ticks: { color: '#64748b', font: { size: 10 }, callback: v => '₹'+v.toLocaleString('en-IN') }, grid: { color: '#1e2d4a20' } }
  }
};

let activeCharts = {};

function destroyChart(id) {
  if (activeCharts[id]) { activeCharts[id].destroy(); delete activeCharts[id]; }
}

function getCtx(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  destroyChart(id);
  return el.getContext('2d');
}

// ── Daily Revenue (last 14 days) ───────────────────────────────────────────
async function renderDailyRevenueChart() {
  const ctx = getCtx('chartDailyRevenue');
  if (!ctx) return;
  const days = 14;
  const labels = [], cashData = [], creditData = [], onlineData = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split('T')[0];
    labels.push(d.toLocaleDateString('en-IN', { month:'short', day:'numeric' }));
    const deliveries = await DeliveryDB.getByDate(dateStr);
    cashData.push(deliveries.filter(x => x.paymentType === 'Cash').reduce((s,x) => s + (x.amountReceived||0), 0));
    creditData.push(deliveries.filter(x => x.paymentType === 'Credit').reduce((s,x) => s + x.totalAmount, 0));
    onlineData.push(deliveries.filter(x => ['UPI','Online'].includes(x.paymentType)).reduce((s,x) => s + (x.amountReceived||0), 0));
  }
  activeCharts['chartDailyRevenue'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Cash', data: cashData, backgroundColor: CHART_COLORS.green + 'cc', borderRadius: 4 },
        { label: 'Credit', data: creditData, backgroundColor: CHART_COLORS.orange + 'cc', borderRadius: 4 },
        { label: 'Online/UPI', data: onlineData, backgroundColor: CHART_COLORS.blue + 'cc', borderRadius: 4 }
      ]
    },
    options: { ...chartDefaults, scales: { ...chartDefaults.scales, x: { ...chartDefaults.scales.x, stacked: false } } }
  });
}

// ── Weekly Growth ─────────────────────────────────────────────────────────
async function renderWeeklyGrowthChart() {
  const ctx = getCtx('chartWeekly');
  if (!ctx) return;
  const labels = [], data = [];
  for (let i = 7; i >= 0; i--) {
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - i * 7 - weekStart.getDay());
    const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 6);
    const from = weekStart.toISOString().split('T')[0];
    const to   = weekEnd.toISOString().split('T')[0];
    const deliveries = await DeliveryDB.getDateRange(from, to);
    const total = deliveries.reduce((s,x) => s + x.totalAmount, 0);
    labels.push(`W${8-i}`);
    data.push(total);
  }
  activeCharts['chartWeekly'] = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Weekly Revenue',
        data,
        borderColor: CHART_COLORS.blue,
        backgroundColor: CHART_COLORS.blue + '22',
        fill: true,
        tension: 0.4,
        pointBackgroundColor: CHART_COLORS.blue,
        pointRadius: 4
      }]
    },
    options: chartDefaults
  });
}

// ── Monthly Performance ───────────────────────────────────────────────────
async function renderMonthlyChart() {
  const ctx = getCtx('chartMonthly');
  if (!ctx) return;
  const labels = [], revenue = [], cans = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    const monthStr = d.toISOString().slice(0, 7);
    const deliveries = await DeliveryDB.getDateRange(monthStr + '-01', monthStr + '-31');
    labels.push(d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }));
    revenue.push(deliveries.reduce((s,x) => s + x.totalAmount, 0));
    cans.push(deliveries.reduce((s,x) => s + (x.quantity||0), 0));
  }
  activeCharts['chartMonthly'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Revenue (₹)', data: revenue, backgroundColor: CHART_COLORS.blue + 'cc', borderRadius: 6, yAxisID: 'y' },
        { label: 'Cans Delivered', data: cans, backgroundColor: CHART_COLORS.teal + 'cc', borderRadius: 6, yAxisID: 'y1' }
      ]
    },
    options: {
      ...chartDefaults,
      scales: {
        x: chartDefaults.scales.x,
        y:  { ...chartDefaults.scales.y, position: 'left' },
        y1: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { drawOnChartArea: false }, position: 'right' }
      }
    }
  });
}

// ── Payment Mix ────────────────────────────────────────────────────────────
async function renderPaymentMixChart() {
  const ctx = getCtx('chartPaymentMix');
  if (!ctx) return;
  const all = await DeliveryDB.getAll();
  const mix = { Cash: 0, Credit: 0, UPI: 0, Online: 0 };
  all.forEach(d => {
    const pt = d.paymentType || 'Cash';
    mix[pt] = (mix[pt] || 0) + d.totalAmount;
  });
  activeCharts['chartPaymentMix'] = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: Object.keys(mix),
      datasets: [{ data: Object.values(mix),
        backgroundColor: [CHART_COLORS.green, CHART_COLORS.orange, CHART_COLORS.blue, CHART_COLORS.purple],
        borderWidth: 0, hoverOffset: 8 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: '#94a3b8', font: { size: 11 }, boxWidth: 12 } },
        tooltip: {
          callbacks: {
            label: ctx => ` ₹${ctx.parsed.toLocaleString('en-IN')} (${ctx.label})`
          }
        }
      },
      cutout: '65%'
    }
  });
}

// ── Customer Growth ────────────────────────────────────────────────────────
async function renderCustomerGrowthChart() {
  const ctx = getCtx('chartCustomerGrowth');
  if (!ctx) return;
  const customers = await CustomerDB.getAll();
  const monthMap = {};
  customers.forEach(c => {
    const m = (c.createdAt || '').slice(0,7);
    if (m) monthMap[m] = (monthMap[m] || 0) + 1;
  });
  const sorted = Object.keys(monthMap).sort();
  let cumulative = 0;
  const data = sorted.map(m => { cumulative += monthMap[m]; return cumulative; });
  activeCharts['chartCustomerGrowth'] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: sorted.map(m => { const d = new Date(m+'-01'); return d.toLocaleDateString('en-IN',{month:'short',year:'2-digit'}); }),
      datasets: [{
        label: 'Total Customers',
        data,
        borderColor: CHART_COLORS.green,
        backgroundColor: CHART_COLORS.green + '22',
        fill: true, tension: 0.4,
        pointBackgroundColor: CHART_COLORS.green, pointRadius: 4
      }]
    },
    options: { ...chartDefaults, scales: { ...chartDefaults.scales, y: { ...chartDefaults.scales.y, ticks: { ...chartDefaults.scales.y.ticks, callback: v => v } } } }
  });
}

// ── Delivery Count Chart ───────────────────────────────────────────────────
async function renderDeliveryChart() {
  const ctx = getCtx('chartDelivery');
  if (!ctx) return;
  const labels = [], data = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split('T')[0];
    const deliveries = await DeliveryDB.getByDate(dateStr);
    labels.push(d.toLocaleDateString('en-IN', { day:'numeric', month:'short' }));
    data.push(deliveries.reduce((s,x) => s + (x.quantity||0), 0));
  }
  activeCharts['chartDelivery'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label: 'Cans Delivered', data,
        backgroundColor: data.map((_,i) => i === data.length-1 ? CHART_COLORS.blue : CHART_COLORS.teal + '99'),
        borderRadius: 6 }]
    },
    options: { ...chartDefaults, scales: { ...chartDefaults.scales, y: { ...chartDefaults.scales.y, ticks: { ...chartDefaults.scales.y.ticks, callback: v => v + ' cans' } } } }
  });
}

async function renderAllCharts() {
  await renderDailyRevenueChart();
  await renderWeeklyGrowthChart();
  await renderMonthlyChart();
  await renderPaymentMixChart();
  await renderCustomerGrowthChart();
  await renderDeliveryChart();
}
