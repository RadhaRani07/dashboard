'use strict';

/* =============================================================
   eSIM Sales Dashboard — Application Logic
   (Authentication removed — dashboard loads directly)
   ============================================================= */

/* ---------- DOM References ---------- */
const $appShell      = document.getElementById('app-shell');
const $sidebar       = document.getElementById('sidebar');
const $sidebarBackdrop = document.getElementById('sidebar-backdrop');
const $hamburger     = document.getElementById('hamburger-btn');

const $statusBadge   = document.getElementById('status-badge');
const $statusText    = document.getElementById('status-text');
const $datePicker    = document.getElementById('date-picker');
const $latestBtn     = document.getElementById('latest-btn');

const $banner        = document.getElementById('status-banner');
const $bannerMsg     = document.getElementById('banner-message');
const $bannerDismiss = document.getElementById('banner-dismiss');

const $kpiRevVal     = document.getElementById('kpi-revenue-value');
const $kpiRevSub     = document.getElementById('kpi-revenue-sub');
const $kpiOrdVal     = document.getElementById('kpi-orders-value');
const $kpiOrdSub     = document.getElementById('kpi-orders-sub');
const $kpiMtdVal     = document.getElementById('kpi-mtd-value');
const $kpiMtdSub     = document.getElementById('kpi-mtd-sub');
const $kpiTopVal     = document.getElementById('kpi-top-value');
const $kpiTopSub     = document.getElementById('kpi-top-sub');

const $trendCanvas   = document.getElementById('trend-chart');
const $trendEmpty    = document.getElementById('trend-empty');
const $destCanvas    = document.getElementById('dest-chart');
const $destLegend    = document.getElementById('dest-legend');
const $destEmpty     = document.getElementById('dest-empty');
const $monthCanvas   = document.getElementById('monthly-chart');
const $monthEmpty    = document.getElementById('monthly-empty');

const $lbBody        = document.getElementById('leaderboard-body');
const $lbPeriod      = document.getElementById('leaderboard-period');
const $lbEmpty       = document.getElementById('leaderboard-empty');

const $navLinks      = document.querySelectorAll('.nav-link');

/* ---------- Chart Instances ---------- */
let trendChartInstance  = null;
let destChartInstance   = null;
let monthChartInstance  = null;

/* ---------- Flatpickr Instance ---------- */
let fpInstance = null;

/* ---------- Cached column names ---------- */
let productDestCol    = null;
let destinationNameCol = null;

/* ===================== HELPERS ===================== */

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatRM(v) {
  const n = Number(v) || 0;
  return 'RM ' + n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function dateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + dd;
}

function monthStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function monthLabel(d) {
  return d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function today() {
  return new Date();
}

function selectedDate() {
  if (fpInstance && fpInstance.selectedDates.length) {
    return fpInstance.selectedDates[0];
  }
  return today();
}

/* ---------- Config Check ---------- */
function isConfigValid() {
  return (
    typeof SUPABASE_URL === 'string' &&
    typeof SUPABASE_ANON_KEY === 'string' &&
    SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
    !SUPABASE_ANON_KEY.includes('YOUR_ANON')
  );
}

/* ===================== STATUS / BANNER ===================== */

function setStatus(mode) {
  $statusBadge.className = 'status-badge ' + mode;
  if (mode === 'live') $statusText.textContent = 'Live';
  else if (mode === 'error') $statusText.textContent = 'Error';
  else $statusText.textContent = 'Preview';
}

function showBanner(msg, type) {
  $bannerMsg.textContent = msg;
  $banner.className = 'status-banner ' + type;
  $banner.classList.remove('hidden');
}

function hideBanner() {
  $banner.classList.add('hidden');
}

/* ===================== SUPABASE REST HELPERS ===================== */

async function pgFetch(path, queryParams) {
  var url = SUPABASE_URL + '/rest/v1/' + path;
  if (queryParams) {
    url += '?' + queryParams;
  }

  try {
    var res = await fetch(url, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
        'Accept': 'application/json'
      }
    });

    if (res.status === 401) {
      return { data: null, errorType: 'auth', message: 'Unauthorized — check your Supabase anon key and RLS policies.' };
    }
    if (res.status === 403) {
      return { data: null, errorType: 'rls', message: 'Permission denied — check your Supabase RLS SELECT policies.' };
    }
    if (!res.ok) {
      var errBody = await res.json().catch(function () { return {}; });
      return { data: null, errorType: 'other', message: errBody.message || 'Request failed (HTTP ' + res.status + ')' };
    }

    var data = await res.json();
    return { data: data, errorType: null, message: null };
  } catch (err) {
    return { data: null, errorType: 'network', message: 'Network error — check your connection.' };
  }
}

function handleFetchError(result) {
  if (!result.errorType) return false;
  showBanner(result.message, 'error');
  setStatus('error');
  return true;
}

/* ===================== DATA FETCHERS ===================== */

function fetchOrders(startDate, endDate) {
  var qs = 'select=order_no,user_id,product_id,amount,discount_amount,created_by,order_date_time'
    + '&order_date_time=gte.' + startDate + 'T00:00:00'
    + '&order_date_time=lte.' + endDate + 'T23:59:59';
  return pgFetch('orders', qs);
}

function fetchUsersMap() {
  return pgFetch('users', 'select=user_id,name,country_code,user_role').then(function (result) {
    if (result.errorType) return result;
    var map = {};
    (result.data || []).forEach(function (u) {
      map[u.user_id] = u.name || 'Unknown';
    });
    return { data: map, errorType: null, message: null };
  });
}

async function detectProductDestCol() {
  if (productDestCol) return productDestCol;
  var result = await pgFetch('products', 'select=*&limit=1');
  if (result.errorType || !result.data || result.data.length === 0) {
    return null;
  }
  var row = result.data[0];
  var candidates = ['allocatedDestinations', 'coverageDestinations', 'destination_id', 'dest_id', 'destination', 'dest'];
  for (var i = 0; i < candidates.length; i++) {
    if (row.hasOwnProperty(candidates[i])) {
      productDestCol = candidates[i];
      return productDestCol;
    }
  }
  return null;
}

/* Detect the primary key column of the products table */
var productPkCol = null;

async function detectProductPkCol() {
  if (productPkCol) return productPkCol;
  var result = await pgFetch('products', 'select=*&limit=1');
  if (result.errorType || !result.data || result.data.length === 0) {
    return null;
  }
  var row = result.data[0];
  var candidates = ['prod_id', 'id', 'product_id'];
  for (var i = 0; i < candidates.length; i++) {
    if (row.hasOwnProperty(candidates[i])) {
      productPkCol = candidates[i];
      return productPkCol;
    }
  }
  return null;
}

async function fetchProductsMap() {
  var col = await detectProductDestCol();
  var pk = await detectProductPkCol();
  if (!col || !pk) {
    return { data: {}, errorType: null, message: null };
  }
  var selectCols = pk + ',' + col;
  if (pk === col) {
    selectCols = pk;
  }
  var result = await pgFetch('products', 'select=' + selectCols);
  if (result.errorType) return result;
  var map = {};
  (result.data || []).forEach(function (p) {
    map[p[pk]] = p[col];
  });
  return { data: map, errorType: null, message: null };
}

/* Detect the primary key column of the destinations table */
var destinationPkCol = null;

async function detectDestPkCol() {
  if (destinationPkCol) return destinationPkCol;
  var result = await pgFetch('destinations', 'select=*&limit=1');
  if (result.errorType || !result.data || result.data.length === 0) {
    return null;
  }
  var row = result.data[0];
  var candidates = ['destination_id', 'dest_id', 'id'];
  for (var i = 0; i < candidates.length; i++) {
    if (row.hasOwnProperty(candidates[i])) {
      destinationPkCol = candidates[i];
      return destinationPkCol;
    }
  }
  return null;
}

async function detectDestNameCol() {
  if (destinationNameCol) return destinationNameCol;
  var result = await pgFetch('destinations', 'select=*&limit=1');
  if (result.errorType || !result.data || result.data.length === 0) {
    return null;
  }
  var row = result.data[0];
  var candidates = ['destination_name', 'name', 'dest_name', 'title', 'label'];
  for (var i = 0; i < candidates.length; i++) {
    if (row.hasOwnProperty(candidates[i])) {
      destinationNameCol = candidates[i];
      return destinationNameCol;
    }
  }
  /* fallback: use first non-pk key */
  var pk = await detectDestPkCol();
  var keys = Object.keys(row);
  for (var j = 0; j < keys.length; j++) {
    if (keys[j] !== pk && keys[j] !== 'id') {
      destinationNameCol = keys[j];
      return destinationNameCol;
    }
  }
  return null;
}

async function fetchDestinationsMap() {
  var pk = await detectDestPkCol();
  var col = await detectDestNameCol();
  if (!pk || !col) {
    return { data: {}, errorType: null, message: null };
  }
  var selectCols = pk + ',' + col;
  if (pk === col) {
    selectCols = pk;
  }
  var result = await pgFetch('destinations', 'select=' + selectCols);
  if (result.errorType) return result;
  var map = {};
  (result.data || []).forEach(function (d) {
    map[d[pk]] = d[col];
  });
  return { data: map, errorType: null, message: null };
}

/* ===================== COMPUTE ===================== */

function netRevenue(row) {
  return (Number(row.amount) || 0) - (Number(row.discount_amount) || 0);
}

function computeKPIs(todayRows, mtdRows, usersMap) {
  var todayRev = 0;
  todayRows.forEach(function (r) { todayRev += netRevenue(r); });

  var mtdRev = 0;
  mtdRows.forEach(function (r) { mtdRev += netRevenue(r); });

  /* Top performer by MTD net revenue (created_by) */
  var revByUser = {};
  mtdRows.forEach(function (r) {
    var uid = r.created_by;
    if (!uid) return;
    revByUser[uid] = (revByUser[uid] || 0) + netRevenue(r);
  });

  var topUid = null;
  var topRev = 0;
  Object.keys(revByUser).forEach(function (uid) {
    if (revByUser[uid] > topRev) {
      topRev = revByUser[uid];
      topUid = uid;
    }
  });

  var topName = topUid ? (usersMap[topUid] || 'Unknown') : '—';

  return {
    todayRev: todayRev,
    todayOrders: todayRows.length,
    mtdRev: mtdRev,
    topPerformer: topName,
    topPerformerRev: topRev
  };
}

/* ===================== RENDER KPIs ===================== */

function renderKPIs(kpis, refDate) {
  $kpiRevVal.textContent = formatRM(kpis.todayRev);
  $kpiRevSub.textContent = dateStr(refDate);
  $kpiOrdVal.textContent = kpis.todayOrders.toLocaleString();
  $kpiOrdSub.textContent = dateStr(refDate);
  $kpiMtdVal.textContent = formatRM(kpis.mtdRev);
  $kpiMtdSub.textContent = monthLabel(refDate) + ' to date';
  $kpiTopVal.textContent = kpis.topPerformer;
  $kpiTopSub.textContent = kpis.topPerformerRev > 0 ? formatRM(kpis.topPerformerRev) + ' MTD' : 'No data';
}

/* ===================== CHARTS ===================== */

var chartColors = [
  '#00d4aa', '#58a6ff', '#f0a500', '#f85149',
  '#3fb950', '#bc8cff', '#ff7eb3', '#79c0ff'
];

var chartTooltipOpts = {
  backgroundColor: '#1c2230',
  borderColor: '#2a3444',
  borderWidth: 1,
  titleColor: '#e6edf3',
  bodyColor: '#e6edf3',
  padding: 10,
  cornerRadius: 6,
  titleFont: { family: "'Segoe UI', system-ui, sans-serif" },
  bodyFont: { family: "'Consolas', 'JetBrains Mono', monospace" }
};

var chartGridColor = '#2a3444';
var chartTickColor = '#7d8590';

/* --- 14-Day Trend --- */
function renderTrendChart(rows, refDate) {
  if (trendChartInstance) {
    trendChartInstance.destroy();
    trendChartInstance = null;
  }

  var dayMap = {};
  var labels = [];
  for (var i = 13; i >= 0; i--) {
    var d = addDays(refDate, -i);
    var key = dateStr(d);
    dayMap[key] = 0;
    labels.push(d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  }

  rows.forEach(function (r) {
    var rDate = (r.order_date_time || '').substring(0, 10);
    if (dayMap.hasOwnProperty(rDate)) {
      dayMap[rDate] += netRevenue(r);
    }
  });

  var values = Object.values(dayMap);
  var hasData = values.some(function (v) { return v > 0; });

  $trendEmpty.classList.toggle('hidden', hasData);
  $trendCanvas.style.display = hasData ? 'block' : 'none';

  if (!hasData) return;

  trendChartInstance = new Chart($trendCanvas, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Revenue',
        data: values,
        borderColor: '#00d4aa',
        backgroundColor: 'rgba(0, 212, 170, 0.08)',
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        pointBackgroundColor: '#00d4aa',
        pointBorderColor: '#1c2230',
        pointBorderWidth: 2,
        pointHoverRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: Object.assign({}, chartTooltipOpts, {
          callbacks: {
            label: function (ctx) { return formatRM(ctx.parsed.y); }
          }
        })
      },
      scales: {
        x: {
          grid: { color: chartGridColor },
          ticks: { color: chartTickColor, font: { size: 11 }, maxRotation: 45 }
        },
        y: {
          grid: { color: chartGridColor },
          ticks: {
            color: chartTickColor,
            font: { size: 11 },
            callback: function (v) { return 'RM ' + v.toLocaleString(); }
          },
          beginAtZero: true
        }
      }
    }
  });
}

/* --- Top Destinations Doughnut --- */
function renderDestChart(rows, productsMap, destinationsMap) {
  if (destChartInstance) {
    destChartInstance.destroy();
    destChartInstance = null;
  }
  $destLegend.innerHTML = '';

  var revByDest = {};
  rows.forEach(function (r) {
    var destRaw = productsMap[r.product_id];
    if (!destRaw) return;
    /* destRaw may be a single ID or comma-separated codes (e.g. "SGP,MYS") */
    var codes = String(destRaw).split(',');
    var rev = netRevenue(r);
    var attributed = false;
    for (var c = 0; c < codes.length; c++) {
      var code = codes[c].trim();
      if (!code) continue;
      var destName = destinationsMap[code];
      if (destName) {
        revByDest[destName] = (revByDest[destName] || 0) + rev;
        attributed = true;
        break; /* attribute to first resolved destination */
      }
    }
    if (!attributed) {
      /* fallback: use the raw first code as the name */
      var fallback = codes[0].trim() || 'Unknown';
      revByDest[fallback] = (revByDest[fallback] || 0) + rev;
    }
  });

  var sorted = Object.keys(revByDest).sort(function (a, b) {
    return revByDest[b] - revByDest[a];
  });

  var top8 = sorted.slice(0, 8);
  var hasData = top8.length > 0;

  $destEmpty.classList.toggle('hidden', hasData);
  $destCanvas.style.display = hasData ? 'block' : 'none';
  $destLegend.style.display = hasData ? 'flex' : 'none';

  if (!hasData) return;

  var labels = top8;
  var values = top8.map(function (k) { return revByDest[k]; });
  var colors = top8.map(function (_, i) { return chartColors[i % chartColors.length]; });

  destChartInstance = new Chart($destCanvas, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: values,
        backgroundColor: colors,
        borderColor: '#1c2230',
        borderWidth: 2,
        hoverOffset: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { display: false },
        tooltip: Object.assign({}, chartTooltipOpts, {
          callbacks: {
            label: function (ctx) {
              return ' ' + ctx.label + ': ' + formatRM(ctx.parsed);
            }
          }
        })
      }
    }
  });

  /* Custom HTML legend */
  top8.forEach(function (name, i) {
    var item = document.createElement('div');
    item.className = 'legend-item';

    var dot = document.createElement('span');
    dot.className = 'legend-dot';
    dot.style.backgroundColor = colors[i];

    var nameSpan = document.createElement('span');
    nameSpan.textContent = name;

    var valSpan = document.createElement('span');
    valSpan.className = 'legend-value';
    valSpan.textContent = formatRM(values[i]);

    item.appendChild(dot);
    item.appendChild(nameSpan);
    item.appendChild(valSpan);
    $destLegend.appendChild(item);
  });
}

/* --- 6-Month Bar Chart --- */
function renderMonthlyChart(rows) {
  if (monthChartInstance) {
    monthChartInstance.destroy();
    monthChartInstance = null;
  }

  var ref = selectedDate();
  var months = [];
  for (var i = 5; i >= 0; i--) {
    var d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    months.push({
      label: d.toLocaleString('en-US', { month: 'short', year: '2-digit' }),
      year: d.getFullYear(),
      month: d.getMonth()
    });
  }

  var revByMonth = {};
  months.forEach(function (m) {
    revByMonth[m.label] = 0;
  });

  rows.forEach(function (r) {
    var dt = r.order_date_time || '';
    var parts = dt.substring(0, 10).split('-');
    if (parts.length < 2) return;
    var ry = parseInt(parts[0], 10);
    var rm = parseInt(parts[1], 10) - 1;
    months.forEach(function (m) {
      if (m.year === ry && m.month === rm) {
        revByMonth[m.label] += netRevenue(r);
      }
    });
  });

  var labels = months.map(function (m) { return m.label; });
  var values = labels.map(function (l) { return revByMonth[l]; });
  var hasData = values.some(function (v) { return v > 0; });

  $monthEmpty.classList.toggle('hidden', hasData);
  $monthCanvas.style.display = hasData ? 'block' : 'none';

  if (!hasData) return;

  monthChartInstance = new Chart($monthCanvas, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Revenue',
        data: values,
        backgroundColor: 'rgba(0, 212, 170, 0.5)',
        borderColor: '#00d4aa',
        borderWidth: 1,
        borderRadius: 4,
        hoverBackgroundColor: 'rgba(0, 212, 170, 0.7)'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: Object.assign({}, chartTooltipOpts, {
          callbacks: {
            label: function (ctx) { return formatRM(ctx.parsed.y); }
          }
        })
      },
      scales: {
        x: {
          grid: { color: chartGridColor },
          ticks: { color: chartTickColor, font: { size: 11 } }
        },
        y: {
          grid: { color: chartGridColor },
          ticks: {
            color: chartTickColor,
            font: { size: 11 },
            callback: function (v) { return 'RM ' + v.toLocaleString(); }
          },
          beginAtZero: true
        }
      }
    }
  });
}

/* ===================== LEADERBOARD ===================== */

function renderLeaderboard(mtdRows, usersMap, totalRevenue) {
  /* Clear */
  while ($lbBody.firstChild) {
    $lbBody.removeChild($lbBody.firstChild);
  }

  if (mtdRows.length === 0) {
    $lbEmpty.classList.remove('hidden');
    return;
  }
  $lbEmpty.classList.add('hidden');

  /* Aggregate by created_by */
  var byUser = {};
  mtdRows.forEach(function (r) {
    var uid = r.created_by;
    if (!uid) return;
    if (!byUser[uid]) {
      byUser[uid] = { orders: 0, revenue: 0 };
    }
    byUser[uid].orders += 1;
    byUser[uid].revenue += netRevenue(r);
  });

  /* Sort descending by revenue */
  var sorted = Object.keys(byUser).sort(function (a, b) {
    return byUser[b].revenue - byUser[a].revenue;
  });

  sorted.forEach(function (uid, idx) {
    var rank = idx + 1;
    var entry = byUser[uid];
    var name = usersMap[uid] || 'Unknown';
    var share = totalRevenue > 0 ? (entry.revenue / totalRevenue) * 100 : 0;

    var tr = document.createElement('tr');

    /* Rank */
    var tdRank = document.createElement('td');
    var badge = document.createElement('span');
    badge.className = 'rank-badge';
    if (rank === 1) badge.classList.add('rank-gold');
    else if (rank === 2) badge.classList.add('rank-silver');
    else if (rank === 3) badge.classList.add('rank-bronze');
    else badge.classList.add('rank-default');
    badge.textContent = rank;
    tdRank.appendChild(badge);
    tr.appendChild(tdRank);

    /* Name */
    var tdName = document.createElement('td');
    tdName.textContent = name;
    tr.appendChild(tdName);

    /* Orders */
    var tdOrders = document.createElement('td');
    tdOrders.textContent = entry.orders;
    tr.appendChild(tdOrders);

    /* Revenue */
    var tdRev = document.createElement('td');
    tdRev.className = 'td-revenue';
    tdRev.textContent = formatRM(entry.revenue);
    tr.appendChild(tdRev);

    /* Share */
    var tdShare = document.createElement('td');
    var shareDiv = document.createElement('div');
    shareDiv.className = 'share-cell';

    var barTrack = document.createElement('div');
    barTrack.className = 'share-bar-track';
    var barFill = document.createElement('div');
    barFill.className = 'share-bar-fill';
    barFill.style.width = Math.min(share, 100) + '%';
    barTrack.appendChild(barFill);

    var pctSpan = document.createElement('span');
    pctSpan.className = 'share-pct';
    pctSpan.textContent = share.toFixed(1) + '%';

    shareDiv.appendChild(barTrack);
    shareDiv.appendChild(pctSpan);
    tdShare.appendChild(shareDiv);
    tr.appendChild(tdShare);

    $lbBody.appendChild(tr);
  });
}

/* ===================== REFRESH DASHBOARD ===================== */

async function refreshDashboard() {
  hideBanner();
  setStatus('preview');

  var ref = selectedDate();
  var todayStr = dateStr(ref);
  var mtdStart = dateStr(monthStart(ref));

  /* 6 months back for bar chart + trend (14 days) */
  var sixMonthsAgo = new Date(ref.getFullYear(), ref.getMonth() - 5, 1);
  var sixMonthStr = dateStr(sixMonthsAgo);
  var trendStart = dateStr(addDays(ref, -13));

  /* We need orders in the broadest range: min(sixMonthStr, trendStart) to todayStr */
  var rangeStart = sixMonthStr < trendStart ? sixMonthStr : trendStart;

  try {
    var results = await Promise.all([
      fetchOrders(todayStr, todayStr),
      fetchOrders(mtdStart, todayStr),
      fetchOrders(rangeStart, todayStr),
      fetchUsersMap(),
      fetchProductsMap(),
      fetchDestinationsMap()
    ]);

    var todayResult     = results[0];
    var mtdResult       = results[1];
    var wideResult      = results[2];
    var usersResult     = results[3];
    var productsResult  = results[4];
    var destsResult     = results[5];

    /* Check errors — stop on first critical */
    for (var i = 0; i < results.length; i++) {
      if (handleFetchError(results[i])) return;
    }

    var todayRows = todayResult.data || [];
    var mtdRows   = mtdResult.data || [];
    var wideRows  = wideResult.data || [];
    var usersMap  = usersResult.data || {};
    var productsMap = productsResult.data || {};
    var destsMap  = destsResult.data || {};

    /* KPIs */
    var kpis = computeKPIs(todayRows, mtdRows, usersMap);
    renderKPIs(kpis, ref);

    /* Charts */
    renderTrendChart(wideRows, ref);
    renderDestChart(mtdRows, productsMap, destsMap);
    renderMonthlyChart(wideRows);

    /* Leaderboard */
    $lbPeriod.textContent = monthLabel(ref);
    renderLeaderboard(mtdRows, usersMap, kpis.mtdRev);

    /* Status */
    var totalRows = todayRows.length + mtdRows.length + wideRows.length;
    if (totalRows === 0) {
      showBanner('No orders found for this period.', 'info');
      setStatus('preview');
    } else {
      setStatus('live');
    }

  } catch (err) {
    showBanner('An unexpected error occurred: ' + err.message, 'error');
    setStatus('error');
  }
}

/* ===================== DATE PICKER ===================== */

function initDatePicker() {
  if (fpInstance) {
    fpInstance.destroy();
  }
  fpInstance = flatpickr($datePicker, {
    dateFormat: 'Y-m-d',
    defaultDate: today(),
    maxDate: 'today',
    disableMobile: true,
    onChange: function () {
      refreshDashboard();
    }
  });
}

/* ===================== NAV LINKS ===================== */

$navLinks.forEach(function (link) {
  link.addEventListener('click', function (e) {
    e.preventDefault();
    $navLinks.forEach(function (l) { l.classList.remove('active'); });
    link.classList.add('active');
    var sectionId = link.getAttribute('data-section');
    var section = document.getElementById(sectionId);
    if (section) {
      section.scrollIntoView({ behavior: 'smooth' });
    }
    /* Close mobile sidebar if open */
    closeSidebar();
  });
});

/* ===================== SIDEBAR / HAMBURGER ===================== */

function openSidebar() {
  $sidebar.classList.add('open');
  $sidebarBackdrop.classList.add('visible');
}

function closeSidebar() {
  $sidebar.classList.remove('open');
  $sidebarBackdrop.classList.remove('visible');
}

$hamburger.addEventListener('click', function () {
  if ($sidebar.classList.contains('open')) {
    closeSidebar();
  } else {
    openSidebar();
  }
});

$sidebarBackdrop.addEventListener('click', function () {
  closeSidebar();
});

/* ===================== EVENT LISTENERS ===================== */

/* Latest button */
$latestBtn.addEventListener('click', function () {
  if (fpInstance) {
    fpInstance.setDate(today(), true);
  }
  refreshDashboard();
});

/* Banner dismiss */
$bannerDismiss.addEventListener('click', function () { hideBanner(); });

/* ===================== INIT ===================== */

function init() {
  if (!isConfigValid()) {
    showBanner('Fill in supabase-config.js with your Supabase URL and anon key.', 'warn');
    setStatus('error');
    return;
  }
  initDatePicker();
  refreshDashboard();
}

init();
