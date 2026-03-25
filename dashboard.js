// ─── Dashboard Engine ─────────────────────────────────────────────────────────
// Generates the full BI dashboard (Screen 4) from cleaned report data.
// Uses ECharts for charts, everything else is vanilla JS.

const DASH_PALETTE = [
  "#1d4ed8", "#0369a1", "#047857", "#7c3aed",
  "#db2777", "#ea580c", "#ca8a04", "#0d9488",
  "#6366f1", "#e11d48", "#65a30d", "#0284c7"
];

const dashEls = {};
const chartInstances = [];

function initDashboard() {
  cacheDashElements();
  bindDashEvents();
}

function cacheDashElements() {
  dashEls.screen = document.getElementById("screen-dashboard");
  dashEls.filters = document.getElementById("dashFilters");
  dashEls.kpiCards = document.getElementById("kpiCards");
  dashEls.alerts = document.getElementById("alertsPanel");
  dashEls.influencers = document.getElementById("influencersPanel");
  dashEls.dataStory = document.getElementById("dataStoryPanel");
  dashEls.insightsCatalog = document.getElementById("insightsCatalog");
  dashEls.kpiCatalog = document.getElementById("kpiCatalog");
  dashEls.tabs = Array.from(document.querySelectorAll(".dash-tab"));
  dashEls.pages = Array.from(document.querySelectorAll(".dash-page"));
  dashEls.exportCsvBtn = document.getElementById("exportCsvBtn");
  dashEls.exportPngBtn = document.getElementById("exportPngBtn");
  dashEls.dashBackBtn = document.getElementById("dashBackButton");
  dashEls.dashboardBtn = document.getElementById("dashboardButton");
}

function bindDashEvents() {
  dashEls.tabs.forEach((tab) => {
    tab.addEventListener("click", () => switchTab(tab.dataset.tab));
  });
  dashEls.exportCsvBtn.addEventListener("click", exportDashCsv);
  dashEls.exportPngBtn.addEventListener("click", exportDashPng);
  dashEls.dashBackBtn.addEventListener("click", () => showScreen("results"));
  dashEls.dashboardBtn.addEventListener("click", handleGenerateDashboard);
}

function switchTab(tabId) {
  dashEls.tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === tabId));
  dashEls.pages.forEach((p) => p.classList.toggle("active", p.id === `tab-${tabId}`));
  resizeAllCharts();
}

function handleGenerateDashboard() {
  if (!state.currentReport) return;
  showScreen("dashboard");
  renderDashboard(state.currentReport);
}

// ─── Main render ──────────────────────────────────────────────────────────────

function renderDashboard(report) {
  disposeAllCharts();
  const analysis = analyzeDataset(report);
  renderFilters(report, analysis);
  renderKpiCards(analysis);
  renderAlerts(analysis);
  renderOverviewCharts(report, analysis);
  renderTrendCharts(report, analysis);
  renderSegmentCharts(report, analysis);
  renderDriverCharts(report, analysis);
  renderInfluencers(report, analysis);
  renderDataStoryWithAI(report, analysis);
  renderInsightsCatalogWithAI(report, analysis);
  renderKpiCatalog(analysis);
  switchTab("overview");
}

// ─── Dataset Analysis Engine ──────────────────────────────────────────────────

function buildNumericStatsMap(numericHeaders, rows) {
  const stats = {};
  for (const h of numericHeaders) {
    const vals = rows.map((r) => Number(r[h])).filter(Number.isFinite);
    if (!vals.length) continue;
    const sum = vals.reduce((a, b) => a + b, 0);
    const avg = sum / vals.length;
    const sorted = [...vals].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
    const variance = vals.reduce((a, v) => a + (v - avg) ** 2, 0) / vals.length;
    const stddev = Math.sqrt(variance);
    stats[h] = { sum, avg, median, min: sorted[0], max: sorted.at(-1), stddev, count: vals.length };
  }
  return stats;
}

function detectAnomalies(numericHeaders, rows, stats, mainCategory) {
  const anomalies = [];
  for (const h of numericHeaders) {
    if (!stats[h] || stats[h].stddev === 0) continue;
    rows.forEach((row, idx) => {
      const v = Number(row[h]);
      if (!Number.isFinite(v)) return;
      const z = (v - stats[h].avg) / stats[h].stddev;
      if (Math.abs(z) > 2) {
        const cat = mainCategory ? row[mainCategory] : `Row ${idx + 1}`;
        anomalies.push({ header: h, value: v, z: Math.round(z * 100) / 100, category: cat, row: idx });
      }
    });
  }
  return anomalies;
}

function buildTimeSeries(rows, mainDate, primaryH) {
  if (!mainDate || !primaryH) return null;
  const byDate = new Map();
  for (const row of rows) {
    const d = String(row[mainDate] || "");
    if (!d) continue;
    const v = Number(row[primaryH]);
    if (!Number.isFinite(v)) continue;
    byDate.set(d, (byDate.get(d) || 0) + v);
  }
  const entries = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (entries.length >= 2) {
    return { dates: entries.map((e) => e[0]), values: entries.map((e) => e[1]) };
  }
  return null;
}

function buildCategoryAgg(rows, mainCategory, primaryH) {
  if (!mainCategory || !primaryH) return null;
  const bucket = new Map();
  for (const row of rows) {
    const cat = String(row[mainCategory] || "Unknown");
    const v = Number(row[primaryH]);
    if (Number.isFinite(v)) bucket.set(cat, (bucket.get(cat) || 0) + v);
  }
  const entries = [...bucket.entries()]
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);
  return entries.length >= 2 ? entries : null;
}

function classifyHeaders(headers, profiles, dateHeaders) {
  const numericHeaders = headers.filter((h) => profiles[h].type === "number");
  const categoryHeaders = headers.filter((h) =>
    profiles[h].isCategory || (profiles[h].type === "text" && !dateHeaders.includes(h))
  );
  return { numericHeaders, categoryHeaders };
}

function findNamedHeaders(numericHeaders, profiles) {
  return {
    revenueH: numericHeaders.find((h) => profiles[h].isRevenue) || null,
    expenseH: numericHeaders.find((h) => profiles[h].isExpense) || null,
    profitH: numericHeaders.find((h) => profiles[h].isProfit) || null,
    churnH: numericHeaders.find((h) => profiles[h].isChurn) || null,
    convH: numericHeaders.find((h) => profiles[h].isConversion || profiles[h].isRate) || null,
    custH: numericHeaders.find((h) => profiles[h].isCustomer) || null,
    orderH: numericHeaders.find((h) => profiles[h].isOrder) || null,
    leadH: numericHeaders.find((h) => profiles[h].isLead) || null,
    npsH: numericHeaders.find((h) => profiles[h].isNps) || null
  };
}

function analyzeDataset(report) {
  const { headers, rows, profiles } = report;
  const dateHeaders = headers.filter((h) => profiles[h].type === "date");
  const { numericHeaders, categoryHeaders } = classifyHeaders(headers, profiles, dateHeaders);
  const mainDate = dateHeaders[0] || null;
  const mainCategory = categoryHeaders[0] || null;
  const named = findNamedHeaders(numericHeaders, profiles);
  const primaryH = named.revenueH || named.profitH || named.custH || named.orderH || named.leadH || numericHeaders[0] || null;

  const stats = buildNumericStatsMap(numericHeaders, rows);
  const anomalies = detectAnomalies(numericHeaders, rows, stats, mainCategory);
  const timeSeries = buildTimeSeries(rows, mainDate, primaryH);
  const categoryAgg = buildCategoryAgg(rows, mainCategory, primaryH);

  const kpis = buildKpiDefinitions(headers, profiles, stats, rows, named);
  const insights = buildStructuredInsights(
    rows, stats, anomalies, categoryAgg, timeSeries,
    { ...named, mainCategory, mainDate, primaryH, profiles }
  );
  const correlations = buildCorrelations(numericHeaders, rows, stats);

  return {
    dateHeaders, numericHeaders, categoryHeaders,
    mainDate, mainCategory, ...named,
    primaryH, stats, anomalies, timeSeries, categoryAgg,
    kpis, insights, correlations,
    rows, headers, profiles
  };
}

// ─── KPI Builder ──────────────────────────────────────────────────────────────

function buildKpiDefinitions(headers, profiles, stats, rows, named) {
  const kpis = [];
  addFinancialKpis(kpis, stats, profiles, named);
  addOperationalKpis(kpis, stats, profiles, named);

  kpis.push({ name: "Row Count", definition: "Number of usable data rows", formula: "COUNTROWS(Data)", value: rows.length, format: "number", action: "Verify dataset completeness" });

  backfillGenericKpis(kpis, stats, profiles);
  return kpis;
}

function addFinancialKpis(kpis, stats, profiles, named) {
  const toAdd = [];
  if (named.revenueH && stats[named.revenueH]) {
    const s = stats[named.revenueH];
    toAdd.push(
      { name: "Total Revenue", definition: `Sum of ${named.revenueH}`, formula: `SUM(${named.revenueH})`, value: s.sum, format: "currency", action: "Evaluate sales mix for growth levers" },
      { name: "Avg Revenue", definition: `Average ${named.revenueH} per row`, formula: `AVERAGE(${named.revenueH})`, value: s.avg, format: "currency", action: "Benchmark per-unit performance" }
    );
  }
  if (named.expenseH && stats[named.expenseH]) {
    toAdd.push({ name: "Total Expenses", definition: `Sum of ${named.expenseH}`, formula: `SUM(${named.expenseH})`, value: stats[named.expenseH].sum, format: "currency", action: "Identify cost reduction opportunities" });
  }
  if (named.revenueH && named.expenseH && stats[named.revenueH] && stats[named.expenseH]) {
    const net = stats[named.revenueH].sum - stats[named.expenseH].sum;
    const margin = stats[named.revenueH].sum > 0 ? net / stats[named.revenueH].sum : 0;
    toAdd.push(
      { name: "Net Margin", definition: "Revenue minus expenses as % of revenue", formula: "(Revenue - Expenses) / Revenue", value: margin * 100, format: "pct", action: "Monitor profitability and cost control" },
      { name: "Net Profit", definition: "Revenue minus expenses", formula: "Revenue - Expenses", value: net, format: "currency", action: "Track absolute profitability trend" }
    );
  }
  if (named.profitH && stats[named.profitH]) {
    toAdd.push({ name: "Total Profit", definition: `Sum of ${named.profitH}`, formula: `SUM(${named.profitH})`, value: stats[named.profitH].sum, format: "currency", action: "Evaluate overall business health" });
  }
  kpis.push(...toAdd);
}

function addOperationalKpis(kpis, stats, profiles, named) {
  const toAdd = [];
  addRateKpi(toAdd, stats, profiles, named.churnH, "Avg Churn Rate", "Prioritize retention interventions");
  addRateKpi(toAdd, stats, profiles, named.convH, "Avg Conversion Rate", "Optimize funnel effectiveness");
  addSumKpi(toAdd, stats, named.custH, "Total Customers", "Track customer base growth");
  addSumKpi(toAdd, stats, named.orderH, "Total Orders", "Monitor transaction volume");
  addSumKpi(toAdd, stats, named.leadH, "Total Leads", "Evaluate top-of-funnel health");
  if (named.npsH && stats[named.npsH]) {
    toAdd.push({ name: "Avg NPS", definition: `Average ${named.npsH}`, formula: `AVERAGE(${named.npsH})`, value: stats[named.npsH].avg, format: "number", action: "Gauge customer satisfaction and loyalty" });
  }
  kpis.push(...toAdd);
}

function addRateKpi(arr, stats, profiles, header, name, action) {
  if (!header || !stats[header]) return;
  const v = stats[header].avg;
  const norm = profiles[header].isRate && v <= 1 ? v * 100 : v;
  arr.push({ name, definition: `Average ${header}`, formula: `AVERAGE(${header})`, value: norm, format: "pct", action });
}

function addSumKpi(arr, stats, header, name, action) {
  if (!header || !stats[header]) return;
  arr.push({ name, definition: `Sum of ${header}`, formula: `SUM(${header})`, value: stats[header].sum, format: "number", action });
}

function backfillGenericKpis(kpis, stats, profiles) {
  for (const h of Object.keys(stats)) {
    if (kpis.length >= 12) break;
    if (kpis.some((k) => k.formula.includes(h))) continue;
    const fmt = profiles[h]?.isRevenue || profiles[h]?.isExpense ? "currency" : "number";
    kpis.push({ name: `Total ${h}`, definition: `Sum of ${h}`, formula: `SUM(${h})`, value: stats[h].sum, format: fmt, action: `Analyze ${h} trends` });
  }
}

// ─── Structured Insights Builder ──────────────────────────────────────────────

function buildStructuredInsights(rows, stats, anomalies, categoryAgg, timeSeries, ctx) {
  const insights = [];
  const push = (ins) => { insights.push(ins); };

  addTimeSeriesInsights(insights, timeSeries, ctx);
  addCategoryInsights(insights, categoryAgg, ctx);
  addAnomalyInsights(insights, anomalies);
  addOpportunityInsights(insights, stats, ctx);

  if (!insights.length) {
    push({
      type: "Where to focus?",
      observation: "No dominant risk signal found — the dataset appears balanced.",
      evidence: `${Object.keys(stats).length} numeric columns analyzed across ${rows.length} rows.`,
      impact: "A balanced dataset means flexibility in choosing where to invest.",
      drivers: "Overview KPI scan.",
      action: "Pick the highest-value segment and run a focused growth experiment.",
      priority: "Medium", owner: "Ops", track: ctx.primaryH || "Overall"
    });
  }

  return insights;
}

function addTimeSeriesInsights(insights, timeSeries, ctx) {
  if (!timeSeries || timeSeries.values.length < 4) return;
  const vals = timeSeries.values;
  addPeriodComparisonInsight(insights, vals, ctx);
  addRecentStreakInsight(insights, vals, ctx);
}

function addPeriodComparisonInsight(insights, vals, ctx) {
  const mid = Math.floor(vals.length / 2);
  const firstHalf = vals.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
  const secondHalf = vals.slice(mid).reduce((a, b) => a + b, 0) / (vals.length - mid);
  const change = firstHalf > 0 ? ((secondHalf - firstHalf) / firstHalf) * 100 : 0;
  const dir = change > 0 ? "increased" : "decreased";

  insights.push({
    type: "What changed?",
    observation: `${ctx.primaryH} ${dir} by ${Math.abs(Math.round(change))}% in the second half of the period vs the first half.`,
    evidence: `First half avg: ${fmtNum(firstHalf)}, Second half avg: ${fmtNum(secondHalf)}.`,
    impact: change > 0 ? "Positive momentum — potential to accelerate." : "Declining trend — needs investigation.",
    drivers: "Trend shift visible in time-series chart.",
    action: change > 0 ? "Identify what drove the lift and double down." : "Root-cause the decline; check for seasonality or execution gaps.",
    priority: Math.abs(change) > 20 ? "High" : "Medium",
    owner: change > 0 ? "Sales" : "Ops",
    track: ctx.primaryH
  });
}

function addRecentStreakInsight(insights, vals, ctx) {
  const last3 = vals.slice(-3);
  const isRising = last3.every((v, i) => i === 0 || v >= last3[i - 1]);
  const isFalling = last3.every((v, i) => i === 0 || v <= last3[i - 1]);
  if (!isRising && !isFalling) return;

  insights.push({
    type: "What changed?",
    observation: `${ctx.primaryH} has been ${isRising ? "rising" : "falling"} for the last 3 periods consecutively.`,
    evidence: `Last 3 values: ${last3.map(fmtNum).join(", ")}.`,
    impact: isRising ? "Sustained growth streak." : "Three consecutive drops are a leading indicator of larger trouble.",
    drivers: "Visible on the trend line.",
    action: isRising ? "Protect the streak — identify and remove obstacles." : "Urgent review needed — check top contributor.",
    priority: isFalling ? "High" : "Low",
    owner: "Ops", track: ctx.primaryH
  });
}

function addCategoryInsights(insights, categoryAgg, ctx) {
  if (!categoryAgg || categoryAgg.length < 2) return;
  const total = categoryAgg.reduce((a, c) => a + c.total, 0);
  let cumulative = 0;
  let count80 = 0;
  for (const cat of categoryAgg) {
    cumulative += cat.total;
    count80 += 1;
    if (cumulative >= total * 0.8) break;
  }

  insights.push({
    type: "Where to focus?",
    observation: `${count80} of ${categoryAgg.length} ${ctx.mainCategory} segments drive 80% of ${ctx.primaryH}.`,
    evidence: `Top: ${categoryAgg[0].name} (${fmtNum(categoryAgg[0].total)}), Bottom: ${categoryAgg.at(-1).name} (${fmtNum(categoryAgg.at(-1).total)}).`,
    impact: "High concentration means both opportunity and risk.",
    drivers: "Pareto distribution in category breakdown.",
    action: `Prioritize the top ${count80} segment(s) for investment and review the bottom for cost cuts.`,
    priority: "High", owner: "Finance", track: ctx.primaryH
  });

  const topPct = total > 0 ? Math.round((categoryAgg[0].total / total) * 100) : 0;
  insights.push({
    type: "Where to focus?",
    observation: `${categoryAgg[0].name} leads at ${topPct}% of total ${ctx.primaryH}.`,
    evidence: `${categoryAgg[0].name}: ${fmtNum(categoryAgg[0].total)} of ${fmtNum(total)}.`,
    impact: topPct >= 50 ? "Single-source dependency risk." : "Clear front-runner worth scaling.",
    drivers: "Dominance visible in bar chart and Pareto.",
    action: topPct >= 50
      ? "Diversify while protecting the lead segment."
      : `Allocate incremental budget to ${categoryAgg[0].name}.`,
    priority: topPct >= 50 ? "High" : "Medium", owner: "Sales", track: ctx.primaryH
  });

  if (categoryAgg.length >= 3) {
    const bottom = categoryAgg.at(-1);
    const bottomPct = total > 0 ? Math.round((bottom.total / total) * 100) : 0;
    insights.push({
      type: "Where to focus?",
      observation: `${bottom.name} contributes only ${bottomPct}% — evaluate whether to fix or cut.`,
      evidence: `${bottom.name}: ${fmtNum(bottom.total)}.`,
      impact: "Low contributors drain resources disproportionately.",
      drivers: "Visible at the tail of the bar chart.",
      action: `Run a cost-benefit review on ${bottom.name} within 2 weeks.`,
      priority: "Medium", owner: "Finance", track: ctx.primaryH
    });
  }
}

function addAnomalyInsights(insights, anomalies) {
  const uniqueAnomHeaders = [...new Set(anomalies.map((a) => a.header))];
  for (const h of uniqueAnomHeaders.slice(0, 4)) {
    const items = anomalies.filter((a) => a.header === h);
    const outlierExamples = items.slice(0, 3).map((a) => `${a.category} (z=${a.z})`).join(", ");
    insights.push({
      type: "Risk / anomaly",
      observation: `${items.length} outlier${items.length > 1 ? "s" : ""} detected in ${h}.`,
      evidence: `Examples: ${outlierExamples}.`,
      impact: "Outliers can skew averages and hide real trends.",
      drivers: "Z-score > 2 standard deviations from mean.",
      action: "Investigate root cause; decide whether to cap, exclude, or act on them.",
      priority: items.some((a) => Math.abs(a.z) > 3) ? "High" : "Medium",
      owner: "Ops", track: h
    });
  }
}

function addOpportunityInsights(insights, stats, ctx) {
  addMarginOpportunity(insights, stats, ctx);
  addConversionOpportunity(insights, stats, ctx);
  addCustomerOpportunity(insights, stats, ctx);
}

function addMarginOpportunity(insights, stats, ctx) {
  if (!ctx.revenueH || !ctx.expenseH || !stats[ctx.revenueH] || !stats[ctx.expenseH]) return;
  const rev = stats[ctx.revenueH].sum;
  const exp = stats[ctx.expenseH].sum;
  if (rev <= 0) return;
  const margin = (rev - exp) / rev;
  const target = 0.3;
  if (margin >= target) return;
  const gap = Math.round((target - margin) * 100);
  insights.push({
    type: "Opportunity",
    observation: `Gross margin is ${Math.round(margin * 100)}% — ${gap}pp below a healthy 30% target.`,
    evidence: `Revenue: ${fmtCurrency(rev)}, Expenses: ${fmtCurrency(exp)}.`,
    impact: `Closing the gap would add ~${fmtCurrency(rev * (target - margin))} in profit.`,
    drivers: "Expense ratio visible on KPI cards.",
    action: "Audit the top 3 cost lines and target a 5pp margin improvement this quarter.",
    priority: "High", owner: "Finance", track: "Net Margin"
  });
}

function addConversionOpportunity(insights, stats, ctx) {
  if (!ctx.convH || !stats[ctx.convH]) return;
  const avg = stats[ctx.convH].avg;
  const norm = ctx.profiles[ctx.convH].isRate && avg <= 1 ? avg * 100 : avg;
  if (norm >= 5) return;
  insights.push({
    type: "Opportunity",
    observation: `Average conversion rate is ${Math.round(norm * 10) / 10}% — significant upside exists.`,
    evidence: `${ctx.convH} average: ${Math.round(norm * 10) / 10}%.`,
    impact: "Even a 1pp lift compounds meaningfully at scale.",
    drivers: "Funnel analysis needed.",
    action: "A/B test the highest-drop-off step in the funnel.",
    priority: "High", owner: "Sales", track: ctx.convH
  });
}

function addCustomerOpportunity(insights, stats, ctx) {
  if (!ctx.custH || !stats[ctx.custH] || !ctx.revenueH || !stats[ctx.revenueH]) return;
  const revPerCust = stats[ctx.revenueH].sum / stats[ctx.custH].sum;
  insights.push({
    type: "Opportunity",
    observation: `Revenue per customer is ${fmtCurrency(revPerCust)} — benchmark against LTV to find upsell potential.`,
    evidence: `Total revenue: ${fmtCurrency(stats[ctx.revenueH].sum)}, Total customers: ${fmtNum(stats[ctx.custH].sum)}.`,
    impact: "Higher ARPU accelerates payback on acquisition cost.",
    drivers: "Derivable from revenue and customer count.",
    action: "Launch one cross-sell or upsell experiment targeting the top customer segment.",
    priority: "Medium", owner: "Sales", track: "Revenue per Customer"
  });
}

// ─── Correlation Builder ──────────────────────────────────────────────────────

function buildCorrelations(numericHeaders, rows, stats) {
  const picked = numericHeaders.filter((h) => stats[h]).slice(0, 8);
  if (picked.length < 2) return null;

  const matrix = [];
  for (const h1 of picked) {
    const row = [];
    for (const h2 of picked) {
      row.push(pearson(rows, h1, h2, stats));
    }
    matrix.push(row);
  }
  return { headers: picked, matrix };
}

function pearson(rows, h1, h2, stats) {
  if (h1 === h2) return 1;
  const s1 = stats[h1];
  const s2 = stats[h2];
  if (!s1 || !s2 || s1.stddev === 0 || s2.stddev === 0) return 0;

  let sumProduct = 0;
  let n = 0;
  for (const row of rows) {
    const v1 = Number(row[h1]);
    const v2 = Number(row[h2]);
    if (!Number.isFinite(v1) || !Number.isFinite(v2)) continue;
    sumProduct += (v1 - s1.avg) * (v2 - s2.avg);
    n += 1;
  }
  return n > 1 ? sumProduct / (n * s1.stddev * s2.stddev) : 0;
}

// ─── Render: Filters ──────────────────────────────────────────────────────────

function renderFilters(report, analysis) {
  const { rows, categoryHeaders } = analysis;

  if (!categoryHeaders.length) {
    dashEls.filters.innerHTML = "";
    return;
  }

  dashEls.filters.innerHTML = categoryHeaders.slice(0, 4).map((h) => {
    const unique = [...new Set(rows.map((r) => String(r[h] || "")))].sort((a, b) => a.localeCompare(b));
    const options = unique.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
    return `<select data-filter-header="${escapeHtml(h)}"><option value="">All ${escapeHtml(h)}</option>${options}</select>`;
  }).join("");

  dashEls.filters.querySelectorAll("select").forEach((sel) => {
    sel.addEventListener("change", () => {
      const filtered = applyFilters(report);
      const filteredReport = { ...report, rows: filtered };
      const a = analyzeDataset(filteredReport);
      renderKpiCards(a);
      renderAlerts(a);
      renderOverviewCharts(filteredReport, a);
      renderTrendCharts(filteredReport, a);
      renderSegmentCharts(filteredReport, a);
      renderDriverCharts(filteredReport, a);
      renderInfluencers(filteredReport, a);
    });
  });
}

function applyFilters(report) {
  const selects = dashEls.filters.querySelectorAll("select");
  let filtered = report.rows;
  selects.forEach((sel) => {
    const header = sel.dataset.filterHeader;
    const value = sel.value;
    if (value) {
      filtered = filtered.filter((r) => String(r[header] || "") === value);
    }
  });
  return filtered;
}

// ─── Render: KPI Cards ────────────────────────────────────────────────────────

function renderKpiCards(analysis) {
  dashEls.kpiCards.innerHTML = analysis.kpis.slice(0, 8).map((kpi) => {
    let display;
    if (kpi.format === "currency") {
      display = fmtCurrencyCompact(kpi.value);
    } else if (kpi.format === "pct") {
      display = `${Math.round(kpi.value * 10) / 10}%`;
    } else {
      display = fmtCompact(kpi.value);
    }
    return `<div class="kpi-card">
      <p class="kpi-label">${escapeHtml(kpi.name)}</p>
      <p class="kpi-value">${escapeHtml(display)}</p>
      <p class="kpi-sub">${escapeHtml(kpi.action)}</p>
    </div>`;
  }).join("");
}

// ─── Render: Alerts ───────────────────────────────────────────────────────────

function renderAlerts(analysis) {
  const items = [];

  // From anomalies
  if (analysis.anomalies.length > 0) {
    items.push({
      priority: analysis.anomalies.some((a) => Math.abs(a.z) > 3) ? "high" : "medium",
      title: `${analysis.anomalies.length} data anomalies detected`,
      desc: `Outliers found in: ${[...new Set(analysis.anomalies.map((a) => a.header))].join(", ")}. Review the Drivers tab for detail.`
    });
  }

  // From insights
  for (const insight of analysis.insights.filter((i) => i.priority === "High").slice(0, 4)) {
    items.push({ priority: "high", title: insight.observation, desc: insight.action });
  }
  for (const insight of analysis.insights.filter((i) => i.priority === "Medium").slice(0, 2)) {
    items.push({ priority: "medium", title: insight.observation, desc: insight.action });
  }

  if (!items.length) {
    items.push({ priority: "low", title: "No urgent alerts", desc: "The dataset appears healthy. Review the Actions tab for growth opportunities." });
  }

  dashEls.alerts.innerHTML = items.map((it) => `
    <div class="alert-item ${it.priority}">
      <span class="alert-badge">${escapeHtml(it.priority)}</span>
      <div class="alert-body">
        <p class="alert-title">${escapeHtml(it.title)}</p>
        <p class="alert-desc">${escapeHtml(it.desc)}</p>
      </div>
    </div>
  `).join("");
}

// ─── Render: Charts ───────────────────────────────────────────────────────────

function makeChart(domId) {
  const el = document.getElementById(domId);
  if (!el) return null;
  const instance = echarts.init(el);
  chartInstances.push(instance);
  return instance;
}

function disposeAllCharts() {
  for (const c of chartInstances) {
    try { c.dispose(); } catch { /* noop */ }
  }
  chartInstances.length = 0;
}

function resizeAllCharts() {
  globalThis.setTimeout(() => {
    for (const c of chartInstances) {
      try { c.resize(); } catch { /* noop */ }
    }
  }, 80);
}

globalThis.addEventListener("resize", () => resizeAllCharts());

// ── Overview charts

function renderOverviewCharts(report, analysis) {
  // Trend overview
  const trendChart = makeChart("chartTrendOverview");
  if (trendChart && analysis.timeSeries) {
    trendChart.setOption({
      tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9", fontSize: 12 }, axisPointer: { type: "cross", crossStyle: { color: "#94a3b8" } } },
      xAxis: { type: "category", data: analysis.timeSeries.dates, axisLabel: { rotate: 30, fontSize: 11, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } }, splitLine: { show: false } },
      yAxis: { type: "value", axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
      series: [{
        data: analysis.timeSeries.values, type: "line", smooth: true,
        lineStyle: { width: 3, color: DASH_PALETTE[0] },
        areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "rgba(29,78,216,0.25)" }, { offset: 1, color: "rgba(29,78,216,0.02)" }] } },
        symbol: "circle", symbolSize: 6,
        itemStyle: { color: DASH_PALETTE[0], borderColor: "#fff", borderWidth: 2 },
        emphasis: { scale: true, itemStyle: { shadowBlur: 12, shadowColor: "rgba(29,78,216,0.4)" } }
      }],
      grid: { left: 55, right: 20, top: 20, bottom: 50 },
      animationDuration: 1200, animationEasing: "cubicInOut"
    });
  } else if (trendChart && analysis.categoryAgg) {
    const cats = analysis.categoryAgg.slice(0, 10);
    trendChart.setOption({
      tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" } },
      xAxis: { type: "category", data: cats.map((c) => c.name), axisLabel: { rotate: 30, fontSize: 11, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } } },
      yAxis: { type: "value", axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
      series: [{
        data: cats.map((c, i) => ({
          value: c.total,
          itemStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: DASH_PALETTE[i % DASH_PALETTE.length] }, { offset: 1, color: DASH_PALETTE[i % DASH_PALETTE.length] + "99" }] }, borderRadius: [6, 6, 0, 0] }
        })),
        type: "bar", barMaxWidth: 40
      }],
      grid: { left: 60, right: 20, top: 20, bottom: 60 },
      animationDuration: 1000, animationEasing: "elasticOut"
    });
  }

  // Top drivers pie -> doughnut with enhanced styling
  const driversChart = makeChart("chartDriversOverview");
  if (driversChart && analysis.categoryAgg) {
    const top5 = analysis.categoryAgg.slice(0, 6);
    driversChart.setOption({
      tooltip: { trigger: "item", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" }, formatter: (p) => `<strong>${p.name}</strong><br/>Value: ${fmtNum(p.value)}<br/>Share: ${p.percent}%` },
      legend: { orient: "vertical", right: 10, top: "center", textStyle: { fontSize: 11, color: "#64748b" } },
      series: [{
        type: "pie", radius: ["42%", "72%"], center: ["40%", "50%"],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 8, borderColor: "#fff", borderWidth: 3 },
        label: { show: false },
        emphasis: { label: { show: true, fontSize: 13, fontWeight: "bold" }, itemStyle: { shadowBlur: 20, shadowColor: "rgba(0,0,0,0.2)" } },
        data: top5.map((c, i) => ({ value: c.total, name: c.name, itemStyle: { color: DASH_PALETTE[i % DASH_PALETTE.length] } }))
      }],
      animationDuration: 1200, animationEasing: "cubicInOut"
    });
  } else if (driversChart) {
    const topKeys = Object.entries(analysis.stats).sort((a, b) => b[1].sum - a[1].sum).slice(0, 5);
    driversChart.setOption({
      tooltip: { trigger: "item", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" } },
      series: [{
        type: "pie", radius: ["42%", "72%"],
        itemStyle: { borderRadius: 8, borderColor: "#fff", borderWidth: 3 },
        emphasis: { itemStyle: { shadowBlur: 20, shadowColor: "rgba(0,0,0,0.2)" } },
        data: topKeys.map(([name, s], i) => ({ value: s.sum, name, itemStyle: { color: DASH_PALETTE[i % DASH_PALETTE.length] } })),
        label: { fontSize: 11 }
      }],
      animationDuration: 1200
    });
  }
}

// ── Trend charts

function renderTrendCharts(report, analysis) {
  renderTimeSeriesChart(analysis);
  renderVarianceChart(analysis);
  renderVarianceDimChart(analysis);
}

function renderTimeSeriesChart(analysis) {
  const tsChart = makeChart("chartTimeSeries");
  if (!tsChart) return;
  if (!analysis.timeSeries) {
    tsChart.setOption(noDataOption("No date column detected for time-series"));
    return;
  }
  const series = analysis.numericHeaders.slice(0, 4).map((h, i) => {
    const byDate = new Map();
    for (const row of analysis.rows) {
      const d = String(row[analysis.mainDate] || "");
      if (!d) continue;
      const v = Number(row[h]);
      if (Number.isFinite(v)) byDate.set(d, (byDate.get(d) || 0) + v);
    }
    return {
      name: h, data: analysis.timeSeries.dates.map((d) => byDate.get(d) || 0),
      type: "line", smooth: true, color: DASH_PALETTE[i],
      lineStyle: { width: 2.5 },
      symbol: "circle", symbolSize: 5,
      emphasis: { scale: true, focus: "series" },
      areaStyle: i === 0 ? { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: DASH_PALETTE[i] + "30" }, { offset: 1, color: DASH_PALETTE[i] + "05" }] } } : undefined
    };
  });
  tsChart.setOption({
    tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9", fontSize: 12 } },
    legend: { top: 0, textStyle: { fontSize: 11, color: "#64748b" } },
    xAxis: { type: "category", data: analysis.timeSeries.dates, axisLabel: { rotate: 30, fontSize: 11, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } }, splitLine: { show: false } },
    yAxis: { type: "value", axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
    series,
    grid: { left: 60, right: 20, top: 40, bottom: 50 },
    animationDuration: 1200, animationEasing: "cubicInOut"
  });
}

function renderVarianceChart(analysis) {
  const varChart = makeChart("chartVariance");
  if (varChart && analysis.timeSeries && analysis.timeSeries.values.length >= 2) {
    const vals = analysis.timeSeries.values;
    const variance = vals.map((v, i) => i === 0 ? 0 : Math.round((v - vals[i - 1]) * 100) / 100);
    varChart.setOption({
      tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" } },
      xAxis: { type: "category", data: analysis.timeSeries.dates, axisLabel: { rotate: 30, fontSize: 11, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } } },
      yAxis: { type: "value", axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
      series: [{
        data: variance.map((v) => ({
          value: v,
          itemStyle: {
            color: v >= 0
              ? { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "#047857" }, { offset: 1, color: "#10b981" }] }
              : { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "#dc2626" }, { offset: 1, color: "#f87171" }] },
            borderRadius: v >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4]
          }
        })),
        type: "bar", barMaxWidth: 32
      }],
      grid: { left: 60, right: 20, top: 20, bottom: 50 },
      animationDuration: 1000, animationEasing: "elasticOut"
    });
  } else if (varChart) {
    varChart.setOption(noDataOption("Need time-series with 2+ periods for variance"));
  }
}

function renderVarianceDimChart(analysis) {
  const varDimChart = makeChart("chartVarianceDim");
  if (varDimChart && analysis.categoryAgg && analysis.categoryAgg.length >= 2) {
    const cats = analysis.categoryAgg;
    const avg = cats.reduce((a, c) => a + c.total, 0) / cats.length;
    varDimChart.setOption({
      tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" } },
      xAxis: { type: "category", data: cats.map((c) => c.name), axisLabel: { rotate: 30, fontSize: 11, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } } },
      yAxis: { type: "value", axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
      series: [{
        data: cats.map((c) => ({
          value: Math.round((c.total - avg) * 100) / 100,
          itemStyle: {
            color: c.total >= avg
              ? { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "#047857" }, { offset: 1, color: "#34d399" }] }
              : { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "#dc2626" }, { offset: 1, color: "#fca5a5" }] },
            borderRadius: c.total >= avg ? [6, 6, 0, 0] : [0, 0, 6, 6]
          }
        })),
        type: "bar", barMaxWidth: 40
      }],
      grid: { left: 60, right: 20, top: 20, bottom: 60 },
      animationDuration: 1000, animationEasing: "elasticOut"
    });
  } else if (varDimChart) {
    varDimChart.setOption(noDataOption("Need category column with 2+ segments"));
  }
}

// ── Segment charts

function renderSegmentCharts(report, analysis) {
  // Top/Bottom
  const tbChart = makeChart("chartTopBottom");
  if (tbChart && analysis.categoryAgg && analysis.categoryAgg.length >= 2) {
    const sorted = [...analysis.categoryAgg];
    tbChart.setOption({
      tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" } },
      xAxis: { type: "value", axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
      yAxis: { type: "category", data: sorted.map((c) => c.name).reverse(), axisLabel: { width: 80, overflow: "truncate", fontSize: 11, color: "#64748b" } },
      series: [{
        data: sorted.map((c, i) => {
          let barColor;
          if (i < 3) barColor = { type: "linear", x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: DASH_PALETTE[0] }, { offset: 1, color: "#60a5fa" }] };
          else if (i >= sorted.length - 2) barColor = { type: "linear", x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: "#dc2626" }, { offset: 1, color: "#fca5a5" }] };
          else barColor = "#cbd5e1";
          return { value: c.total, itemStyle: { color: barColor, borderRadius: [0, 6, 6, 0] } };
        }).reverse(),
        type: "bar", barMaxWidth: 24,
        emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.15)" } }
      }],
      grid: { left: 100, right: 20, top: 10, bottom: 20 },
      animationDuration: 1000, animationEasing: "elasticOut"
    });
  } else if (tbChart) {
    tbChart.setOption(noDataOption("Need category data for Top/Bottom"));
  }

  // Pareto
  const paretoChart = makeChart("chartPareto");
  if (paretoChart && analysis.categoryAgg && analysis.categoryAgg.length >= 2) {
    const cats = analysis.categoryAgg;
    const total = cats.reduce((a, c) => a + c.total, 0);
    let cum = 0;
    const cumPcts = cats.map((c) => { cum += c.total; return total > 0 ? Math.round((cum / total) * 1000) / 10 : 0; });

    paretoChart.setOption({
      tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" } },
      xAxis: { type: "category", data: cats.map((c) => c.name), axisLabel: { rotate: 30, fontSize: 11, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } } },
      yAxis: [
        { type: "value", name: analysis.primaryH || "Value", nameTextStyle: { color: "#64748b", fontSize: 11 }, axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
        { type: "value", name: "Cumulative %", max: 100, nameTextStyle: { color: "#64748b", fontSize: 11 }, axisLabel: { formatter: "{value}%", fontSize: 11, color: "#64748b" }, splitLine: { show: false } }
      ],
      series: [
        {
          data: cats.map((c, i) => ({
            value: c.total,
            itemStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: DASH_PALETTE[0] }, { offset: 1, color: DASH_PALETTE[0] + "88" }] }, borderRadius: [6, 6, 0, 0] }
          })),
          type: "bar", barMaxWidth: 36, yAxisIndex: 0
        },
        {
          data: cumPcts, type: "line", smooth: true, color: DASH_PALETTE[3], yAxisIndex: 1,
          symbol: "circle", symbolSize: 7,
          lineStyle: { width: 2.5 },
          itemStyle: { borderColor: "#fff", borderWidth: 2 },
          markLine: { silent: true, symbol: "none", lineStyle: { color: "#f59e0b", type: "dashed", width: 1.5 }, data: [{ yAxis: 80, label: { formatter: "80%", fontSize: 10, color: "#f59e0b" } }] }
        }
      ],
      grid: { left: 60, right: 60, top: 30, bottom: 60 },
      animationDuration: 1200, animationEasing: "cubicInOut"
    });
  } else if (paretoChart) {
    paretoChart.setOption(noDataOption("Need category data for Pareto"));
  }

  // Heatmap
  const hmChart = makeChart("chartHeatmap");
  if (hmChart && analysis.categoryHeaders.length >= 1 && analysis.numericHeaders.length >= 2) {
    const catH = analysis.categoryHeaders[0];
    const numHs = analysis.numericHeaders.slice(0, 6);
    const catValues = [...new Set(analysis.rows.map((r) => String(r[catH] || "")))].slice(0, 12);

    const data = [];
    let minVal = Infinity;
    let maxVal = -Infinity;
    catValues.forEach((cat, ci) => {
      numHs.forEach((nh, ni) => {
        const vals = analysis.rows.filter((r) => String(r[catH]) === cat).map((r) => Number(r[nh])).filter(Number.isFinite);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        data.push([ni, ci, Math.round(avg * 100) / 100]);
        if (avg < minVal) minVal = avg;
        if (avg > maxVal) maxVal = avg;
      });
    });

    hmChart.setOption({
      tooltip: { backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" }, formatter: (p) => `<strong>${catValues[p.value[1]]}</strong> × ${numHs[p.value[0]]}<br/>Value: ${fmtNum(p.value[2])}` },
      xAxis: { type: "category", data: numHs, axisLabel: { rotate: 30, fontSize: 11, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } } },
      yAxis: { type: "category", data: catValues, axisLabel: { fontSize: 11, color: "#64748b" } },
      visualMap: { min: minVal, max: maxVal, calculable: true, orient: "horizontal", left: "center", bottom: 0, inRange: { color: ["#eff6ff", "#93c5fd", "#3b82f6", "#1d4ed8", "#1e3a8a"] }, textStyle: { color: "#64748b" } },
      series: [{ type: "heatmap", data, label: { show: data.length <= 40, fontSize: 10, color: "#fff" }, itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.2)" } } }],
      grid: { left: 100, right: 20, top: 10, bottom: 60 },
      animationDuration: 1000
    });
  } else if (hmChart) {
    hmChart.setOption(noDataOption("Need 1 category + 2 numeric columns for heatmap"));
  }
}

// ── Driver charts

function renderDriverCharts(report, analysis) {
  // Correlation heatmap
  const corrChart = makeChart("chartCorrelation");
  if (corrChart && analysis.correlations) {
    const { headers: cHeaders, matrix } = analysis.correlations;
    const data = [];
    matrix.forEach((row, ri) => {
      row.forEach((val, ci) => {
        data.push([ci, ri, Math.round(val * 100) / 100]);
      });
    });

    corrChart.setOption({
      tooltip: { backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" }, formatter: (p) => `<strong>${cHeaders[p.value[0]]}</strong> × ${cHeaders[p.value[1]]}<br/>Correlation: ${p.value[2]}` },
      xAxis: { type: "category", data: cHeaders, axisLabel: { rotate: 45, fontSize: 10, color: "#64748b" }, axisLine: { lineStyle: { color: "#e2e8f0" } } },
      yAxis: { type: "category", data: cHeaders, axisLabel: { fontSize: 10, color: "#64748b" } },
      visualMap: { min: -1, max: 1, calculable: true, orient: "horizontal", left: "center", bottom: 0, inRange: { color: ["#dc2626", "#fca5a5", "#f8fafc", "#86efac", "#047857"] }, textStyle: { color: "#64748b" } },
      series: [{ type: "heatmap", data, label: { show: data.length <= 64, fontSize: 10, formatter: (p) => p.value[2].toFixed(1) }, itemStyle: { borderColor: "#fff", borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.2)" } } }],
      grid: { left: 90, right: 20, top: 10, bottom: 60 },
      animationDuration: 1000
    });
  } else if (corrChart) {
    corrChart.setOption(noDataOption("Need 2+ numeric columns for correlations"));
  }

  // Scatter
  const scatterChart = makeChart("chartScatter");
  if (scatterChart && analysis.numericHeaders.length >= 2) {
    const h1 = analysis.numericHeaders[0];
    const h2 = analysis.numericHeaders[1];
    const data = analysis.rows.map((r) => [Number(r[h1]) || 0, Number(r[h2]) || 0]);

    scatterChart.setOption({
      tooltip: { backgroundColor: "rgba(15,23,42,0.88)", borderColor: "transparent", textStyle: { color: "#f1f5f9" }, formatter: (p) => `<strong>${h1}</strong>: ${fmtNum(p.value[0])}<br/><strong>${h2}</strong>: ${fmtNum(p.value[1])}` },
      xAxis: { type: "value", name: h1, nameTextStyle: { color: "#64748b", fontSize: 11 }, axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
      yAxis: { type: "value", name: h2, nameTextStyle: { color: "#64748b", fontSize: 11 }, axisLabel: { fontSize: 11, color: "#64748b" }, splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } } },
      series: [{
        type: "scatter", data, symbolSize: 10,
        itemStyle: {
          color: { type: "radial", x: 0.5, y: 0.5, r: 0.5, colorStops: [{ offset: 0, color: DASH_PALETTE[0] }, { offset: 1, color: DASH_PALETTE[0] + "88" }] },
          shadowBlur: 4, shadowColor: "rgba(29,78,216,0.3)"
        },
        emphasis: { scale: 1.5, itemStyle: { shadowBlur: 12, shadowColor: "rgba(29,78,216,0.5)" } }
      }],
      grid: { left: 60, right: 20, top: 20, bottom: 50 },
      animationDuration: 1200, animationEasing: "cubicInOut"
    });
  } else if (scatterChart) {
    scatterChart.setOption(noDataOption("Need 2+ numeric columns for scatter"));
  }
}

// ── Influencers

function renderInfluencers(report, analysis) {
  if (!analysis.primaryH || !analysis.categoryHeaders.length) {
    dashEls.influencers.innerHTML = "<p class=\"muted\">Need category and numeric columns to identify influencers.</p>";
    return;
  }

  const results = [];
  for (const catH of analysis.categoryHeaders.slice(0, 5)) {
    const groups = new Map();
    for (const row of analysis.rows) {
      const cat = String(row[catH] || "Unknown");
      if (!groups.has(cat)) groups.set(cat, []);
      const v = Number(row[analysis.primaryH]);
      if (Number.isFinite(v)) groups.get(cat).push(v);
    }
    const avgs = [...groups.entries()].map(([name, vals]) => ({
      name,
      avg: vals.reduce((a, b) => a + b, 0) / vals.length
    })).sort((a, b) => b.avg - a.avg);

    if (avgs.length >= 2) {
      const spread = avgs[0].avg - avgs.at(-1).avg;
      results.push({ dimension: catH, topValue: avgs[0].name, spread, topAvg: avgs[0].avg });
    }
  }

  results.sort((a, b) => b.spread - a.spread);
  const maxSpread = results[0]?.spread || 1;

  dashEls.influencers.innerHTML = results.map((r) => {
    const pct = Math.round((r.spread / maxSpread) * 100);
    return `<div class="influencer-row">
      <span class="influencer-label">${escapeHtml(r.dimension)}</span>
      <div class="influencer-bar-track"><div class="influencer-bar-fill" style="width:${pct}%"></div></div>
      <span class="influencer-value">${fmtNum(r.spread)}</span>
    </div>`;
  }).join("") || "<p class=\"muted\">Not enough segments for influencer analysis.</p>";
}

// ─── Render: Data Story ───────────────────────────────────────────────────────

async function renderDataStoryWithAI(report, analysis) {
  // Try AI first, fall back to rule-based
  const aiUsed = await renderAIDataStory(report, analysis);
  if (!aiUsed) {
    renderDataStory(report, analysis);
  }
}

function renderDataStory(report, analysis) {
  const parts = buildStoryParts(analysis);
  dashEls.dataStory.innerHTML = parts.join("");
}

function buildStoryParts(analysis) {
  const dateSuffix = analysis.dateHeaders.length ? ", " + analysis.dateHeaders.length + " date" : "";
  const segLine = analysis.mainCategory
    ? " The primary segmentation dimension is <strong>" + escapeHtml(analysis.mainCategory) + "</strong>."
    : "";
  const timeLine = analysis.mainDate
    ? " Time dimension: <strong>" + escapeHtml(analysis.mainDate) + "</strong>."
    : " No explicit time dimension was detected.";

  const parts = [
    "<h4>Context</h4>",
    "<p>This dataset contains <strong>" + analysis.rows.length + " rows</strong> across" +
    " <strong>" + analysis.headers.length + " columns</strong>" +
    " (" + analysis.numericHeaders.length + " numeric, " + analysis.categoryHeaders.length + " categorical" + dateSuffix + ")." +
    segLine + timeLine + "</p>"
  ];

  // Headline
  parts.push("<h4>Key Takeaway</h4>");
  if (analysis.insights.length > 0) {
    const topInsight = analysis.insights.find((i) => i.priority === "High") || analysis.insights[0];
    parts.push("<p><strong>" + escapeHtml(topInsight.observation) + "</strong> " + escapeHtml(topInsight.impact) + "</p>");
  } else {
    parts.push("<p>The data is well-balanced with no single dominant risk. Focus on incremental growth experiments.</p>");
  }

  // Performance
  const perfItems = analysis.kpis.slice(0, 6).map((kpi) => {
    let display;
    if (kpi.format === "currency") display = fmtCurrency(kpi.value);
    else if (kpi.format === "pct") display = Math.round(kpi.value * 10) / 10 + "%";
    else display = fmtNum(kpi.value);
    return "<li><strong>" + escapeHtml(kpi.name) + "</strong>: " + escapeHtml(display) + "</li>";
  });
  parts.push("<h4>Performance Summary</h4><ul>" + perfItems.join("") + "</ul>");

  // Drivers
  if (analysis.categoryAgg && analysis.categoryAgg.length >= 2) {
    const top3 = analysis.categoryAgg.slice(0, 3);
    const driverList = top3.map((c) => "<strong>" + escapeHtml(c.name) + "</strong> (" + fmtNum(c.total) + ")").join(", ");
    parts.push("<h4>Key Drivers</h4>",
      "<p>The top contributors by " + escapeHtml(analysis.mainCategory) + " are: " + driverList + ".</p>");
  }

  // Risks
  const risks = analysis.insights.filter((i) => i.type === "Risk / anomaly");
  if (risks.length > 0) {
    const riskItems = risks.slice(0, 3).map((r) =>
      "<li>" + escapeHtml(r.observation) + " \u2014 " + escapeHtml(r.action) + "</li>"
    );
    parts.push("<h4>Risks</h4><ul>" + riskItems.join("") + "</ul>");
  }

  // Actions
  const actions = analysis.insights.filter((i) => i.priority === "High");
  if (actions.length > 0) {
    const actionItems = actions.slice(0, 4).map((a) =>
      "<li><strong>" + escapeHtml(a.action) + "</strong> (Owner: " + escapeHtml(a.owner) + ", Track: " + escapeHtml(a.track) + ")</li>"
    );
    parts.push("<h4>Recommended Actions (Ranked)</h4><ul>" + actionItems.join("") + "</ul>");
  }

  // Monitoring
  const kpiNames = analysis.kpis.slice(0, 4).map((k) => "<strong>" + escapeHtml(k.name) + "</strong>").join(", ");
  parts.push("<h4>How to Monitor</h4>",
    "<p>Track these KPIs weekly: " + kpiNames + ". Set alerts for any metric that deviates more than 2 standard deviations from its rolling average.</p>");

  return parts;
}

// ─── Render: Insights Catalog ─────────────────────────────────────────────────

async function renderInsightsCatalogWithAI(report, analysis) {
  const aiUsed = await renderAIInsights(report, analysis);
  if (!aiUsed) {
    renderInsightsCatalog(analysis);
  }
}

function renderInsightsCatalog(analysis) {
  dashEls.insightsCatalog.innerHTML = analysis.insights.map((ins) => `
    <article class="insight-entry">
      <h4>
        <span class="priority-badge ${ins.priority.toLowerCase()}">${escapeHtml(ins.priority)}</span>
        ${escapeHtml(ins.observation)}
      </h4>
      <dl>
        <dt>Type</dt><dd>${escapeHtml(ins.type)}</dd>
        <dt>Evidence</dt><dd>${escapeHtml(ins.evidence)}</dd>
        <dt>Impact</dt><dd>${escapeHtml(ins.impact)}</dd>
        <dt>Likely Drivers</dt><dd>${escapeHtml(ins.drivers)}</dd>
        <dt>Action</dt><dd><strong>${escapeHtml(ins.action)}</strong></dd>
        <dt>Owner</dt><dd>${escapeHtml(ins.owner)}</dd>
        <dt>Track</dt><dd>${escapeHtml(ins.track)}</dd>
      </dl>
    </article>
  `).join("");
}

// ─── Render: KPI Catalog ──────────────────────────────────────────────────────

function renderKpiCatalog(analysis) {
  const head = "<tr><th>KPI</th><th>Definition</th><th>Formula</th><th>Value</th><th>Action</th></tr>";
  const body = analysis.kpis.map((kpi) => {
    let display;
    if (kpi.format === "currency") display = fmtCurrency(kpi.value);
    else if (kpi.format === "pct") display = `${Math.round(kpi.value * 10) / 10}%`;
    else display = fmtNum(kpi.value);
    return `<tr>
      <td><strong>${escapeHtml(kpi.name)}</strong></td>
      <td>${escapeHtml(kpi.definition)}</td>
      <td><code>${escapeHtml(kpi.formula)}</code></td>
      <td>${escapeHtml(display)}</td>
      <td>${escapeHtml(kpi.action)}</td>
    </tr>`;
  }).join("");

  dashEls.kpiCatalog.innerHTML = `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

// ─── Export ───────────────────────────────────────────────────────────────────

function exportDashCsv() {
  if (!state.currentReport) return;
  const { headers, rows } = state.currentReport;
  const csvRows = [headers.join(",")];
  for (const row of rows) {
    csvRows.push(headers.map((h) => {
      const val = String(row[h] ?? "");
      return val.includes(",") || val.includes('"') ? `"${val.replaceAll('"', '""')}"` : val;
    }).join(","));
  }
  downloadBlob(csvRows.join("\n"), "datainsights-cleaned.csv", "text/csv");
}

function exportDashPng() {
  // Export the first visible chart as PNG
  const activeChart = chartInstances.find((c) => {
    try {
      const dom = c.getDom();
      return dom && dom.offsetWidth > 0;
    } catch { return false; }
  });
  if (!activeChart) {
    showToast("No visible chart to export.");
    return;
  }
  const url = activeChart.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: "#ffffff" });
  const link = document.createElement("a");
  link.href = url;
  link.download = "datainsights-chart.png";
  link.click();
}

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function noDataOption(message) {
  return {
    title: {
      text: message,
      left: "center", top: "center",
      textStyle: { color: "#94a3b8", fontSize: 13, fontWeight: "normal" }
    }
  };
}

function fmtNum(v) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: v % 1 === 0 ? 0 : 2 }).format(v);
}

function fmtCurrency(v) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v || 0);
}

function fmtCompact(v) {
  const abs = Math.abs(v);
  if (abs >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (abs >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (abs >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return v % 1 === 0 ? String(v) : v.toFixed(1);
}

function fmtCurrencyCompact(v) {
  const n = v || 0;
  const abs = Math.abs(n);
  if (abs >= 1e9) return "$" + (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (abs >= 1e6) return "$" + (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (abs >= 1e3) return "$" + (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return "$" + (n % 1 === 0 ? String(n) : n.toFixed(1));
}

// Initialization — runs after app.js has loaded
document.addEventListener("DOMContentLoaded", () => {
  // Small delay to ensure app.js elements are ready
  globalThis.setTimeout(initDashboard, 0);
});

// Fallback: if DOMContentLoaded already fired
if (document.readyState !== "loading") {
  globalThis.setTimeout(initDashboard, 0);
}
