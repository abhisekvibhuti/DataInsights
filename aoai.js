// ─── Azure OpenAI Integration ─────────────────────────────────────────────────
// Provides AI-powered Data Story and Actionable Insights via Azure OpenAI.

const aoaiConfig = {
  endpoint: "",
  apiKey: "",
  deploymentName: "",
  apiVersion: "2024-12-01-preview"
};

function loadAoaiConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem("dataInsights.aoaiConfig") || "{}");
    if (saved.endpoint) aoaiConfig.endpoint = saved.endpoint;
    if (saved.apiKey) aoaiConfig.apiKey = saved.apiKey;
    if (saved.deploymentName) aoaiConfig.deploymentName = saved.deploymentName;
    if (saved.apiVersion) aoaiConfig.apiVersion = saved.apiVersion;
  } catch { /* ignore corrupt data */ }
}

function saveAoaiConfig() {
  localStorage.setItem("dataInsights.aoaiConfig", JSON.stringify({
    endpoint: aoaiConfig.endpoint,
    apiKey: aoaiConfig.apiKey,
    deploymentName: aoaiConfig.deploymentName,
    apiVersion: aoaiConfig.apiVersion
  }));
}

function isAoaiConfigured() {
  return !!(aoaiConfig.endpoint && aoaiConfig.apiKey && aoaiConfig.deploymentName);
}

// ─── Config Panel ─────────────────────────────────────────────────────────────

function initAoaiConfigPanel() {
  const panel = document.getElementById("aoaiConfigPanel");
  if (!panel) return;

  loadAoaiConfig();

  const toggle = document.getElementById("aoaiToggleBtn");
  const form = document.getElementById("aoaiConfigForm");
  const status = document.getElementById("aoaiStatus");

  if (toggle) {
    toggle.addEventListener("click", () => {
      form.classList.toggle("hidden");
      toggle.textContent = form.classList.contains("hidden") ? "Configure AI" : "Hide Config";
    });
  }

  // Populate fields from saved config
  const epInput = document.getElementById("aoaiEndpoint");
  const keyInput = document.getElementById("aoaiApiKey");
  const depInput = document.getElementById("aoaiDeployment");
  const verInput = document.getElementById("aoaiApiVersion");

  if (epInput) epInput.value = aoaiConfig.endpoint;
  if (keyInput) keyInput.value = aoaiConfig.apiKey;
  if (depInput) depInput.value = aoaiConfig.deploymentName;
  if (verInput) verInput.value = aoaiConfig.apiVersion;

  updateAoaiStatus(status);

  const saveBtn = document.getElementById("aoaiSaveBtn");
  if (saveBtn) {
    saveBtn.addEventListener("click", () => {
      aoaiConfig.endpoint = (epInput?.value || "").trim().replace(/\/+$/, "");
      aoaiConfig.apiKey = (keyInput?.value || "").trim();
      aoaiConfig.deploymentName = (depInput?.value || "").trim();
      aoaiConfig.apiVersion = (verInput?.value || "").trim() || "2024-12-01-preview";
      saveAoaiConfig();
      updateAoaiStatus(status);
      if (form) form.classList.add("hidden");
      if (toggle) toggle.textContent = "Configure AI";
      showToast(isAoaiConfigured() ? "Azure OpenAI configured. Generate dashboard to use AI insights." : "Azure OpenAI configuration cleared.");
    });
  }
}

function updateAoaiStatus(statusEl) {
  if (!statusEl) return;
  if (isAoaiConfigured()) {
    statusEl.innerHTML = '<span class="aoai-dot connected"></span> AI Connected';
    statusEl.className = "aoai-status connected";
  } else {
    statusEl.innerHTML = '<span class="aoai-dot"></span> AI Not Configured';
    statusEl.className = "aoai-status";
  }
}

// ─── Azure OpenAI API Call ────────────────────────────────────────────────────

async function callAzureOpenAI(systemPrompt, userPrompt) {
  if (!isAoaiConfigured()) return null;

  const url = `${aoaiConfig.endpoint}/openai/deployments/${encodeURIComponent(aoaiConfig.deploymentName)}/chat/completions?api-version=${encodeURIComponent(aoaiConfig.apiVersion)}`;

  const body = {
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    temperature: 0.4,
    max_tokens: 2000
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": aoaiConfig.apiKey
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "Unknown error");
    throw new Error(`Azure OpenAI API error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || null;
}

// ─── AI-Enhanced Data Story ───────────────────────────────────────────────────

function buildDataSummaryForAI(report, analysis) {
  const lines = [];
  lines.push(`Dataset: ${analysis.rows.length} rows, ${analysis.headers.length} columns`);
  lines.push(`Numeric columns: ${analysis.numericHeaders.join(", ")}`);
  lines.push(`Category columns: ${analysis.categoryHeaders.join(", ")}`);
  if (analysis.dateHeaders.length) lines.push(`Date columns: ${analysis.dateHeaders.join(", ")}`);

  // KPIs
  lines.push("\nKey Performance Indicators:");
  for (const kpi of analysis.kpis.slice(0, 10)) {
    let display;
    if (kpi.format === "currency") display = fmtCurrency(kpi.value);
    else if (kpi.format === "pct") display = `${Math.round(kpi.value * 10) / 10}%`;
    else display = fmtNum(kpi.value);
    lines.push(`  - ${kpi.name}: ${display}`);
  }

  // Category breakdown
  if (analysis.categoryAgg && analysis.categoryAgg.length >= 2) {
    lines.push(`\nTop segments by ${analysis.mainCategory} (${analysis.primaryH}):`);
    for (const cat of analysis.categoryAgg.slice(0, 8)) {
      lines.push(`  - ${cat.name}: ${fmtNum(cat.total)}`);
    }
  }

  // Trend info
  if (analysis.timeSeries) {
    const vals = analysis.timeSeries.values;
    const first = vals[0];
    const last = vals[vals.length - 1];
    const change = first > 0 ? ((last - first) / first * 100).toFixed(1) : "N/A";
    lines.push(`\nTime series (${analysis.mainDate}): ${vals.length} periods`);
    lines.push(`  First value: ${fmtNum(first)}, Last value: ${fmtNum(last)}, Change: ${change}%`);
  }

  // Anomalies
  if (analysis.anomalies.length > 0) {
    const uniqueHeaders = [...new Set(analysis.anomalies.map(a => a.header))];
    lines.push(`\nAnomalies detected: ${analysis.anomalies.length} outliers across ${uniqueHeaders.join(", ")}`);
  }

  // Correlations
  if (analysis.correlations) {
    const { headers: cH, matrix } = analysis.correlations;
    const strongCorrs = [];
    for (let i = 0; i < matrix.length; i++) {
      for (let j = i + 1; j < matrix[i].length; j++) {
        const val = matrix[i][j];
        if (Math.abs(val) > 0.5) {
          strongCorrs.push(`${cH[i]} <-> ${cH[j]}: ${val.toFixed(2)}`);
        }
      }
    }
    if (strongCorrs.length) {
      lines.push(`\nStrong correlations:`);
      strongCorrs.slice(0, 5).forEach(c => lines.push(`  - ${c}`));
    }
  }

  // Rule-based insights summary
  if (analysis.insights.length > 0) {
    lines.push(`\nRule-based insights detected:`);
    for (const ins of analysis.insights.slice(0, 6)) {
      lines.push(`  - [${ins.priority}] ${ins.observation}`);
    }
  }

  return lines.join("\n");
}

async function generateAIDataStory(report, analysis) {
  const dataSummary = buildDataSummaryForAI(report, analysis);

  const systemPrompt = `You are a senior business intelligence analyst writing an executive data story. 
Write in clear, professional language. Structure your response in HTML using <h4> for section headers and <p>, <ul>, <li> for content.

Include these sections:
1. **Executive Summary** - 2-3 sentences capturing the overall state of the business
2. **Key Findings** - The most important patterns and insights from the data (bullet points)
3. **Performance Deep-Dive** - Detailed analysis of the metrics, trends, and segment performance
4. **Risk Assessment** - Highlight risks, anomalies, and areas needing attention
5. **Strategic Recommendations** - Specific, actionable recommendations with clear owners and timelines (numbered list)
6. **Monitoring Plan** - What to track going forward and alert thresholds

Be specific: reference actual numbers, percentages, and segment names from the data. 
Do not use markdown formatting - use only HTML tags.
Keep the total response under 800 words.`;

  const userPrompt = `Analyze this business dataset and generate an executive data story:\n\n${dataSummary}`;

  return callAzureOpenAI(systemPrompt, userPrompt);
}

async function generateAIInsights(report, analysis) {
  const dataSummary = buildDataSummaryForAI(report, analysis);

  const systemPrompt = `You are a data analytics expert generating actionable business insights.

For each insight, output a JSON array of objects with these fields:
- "type": one of "Strategic", "Tactical", "Risk", "Opportunity", "Quick Win"
- "observation": what the data shows (1 sentence)
- "evidence": supporting data points
- "impact": estimated business impact
- "action": specific recommended action
- "priority": "High", "Medium", or "Low"
- "owner": suggested team/role (e.g. "Sales", "Marketing", "Finance", "Ops", "Product")
- "timeline": suggested timeline (e.g. "This week", "Next 2 weeks", "This quarter")
- "kpi_to_track": which metric to monitor

Generate 6-10 high-quality insights. Focus on actionability - each insight should lead to a clear decision.
Output ONLY valid JSON, no markdown code blocks, no extra text.`;

  const userPrompt = `Generate actionable insights from this data:\n\n${dataSummary}`;

  const result = await callAzureOpenAI(systemPrompt, userPrompt);
  if (!result) return null;

  try {
    // Strip markdown code fences if present
    const cleaned = result.replace(/^```json?\s*/i, "").replace(/\s*```$/i, "").trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

// ─── Enhanced Renderers (AI-powered) ──────────────────────────────────────────

async function renderAIDataStory(report, analysis) {
  const panel = dashEls.dataStory;
  if (!panel) return false;

  if (!isAoaiConfigured()) return false;

  // Show loading state
  panel.innerHTML = `
    <div class="ai-loading">
      <div class="ai-spinner"></div>
      <p>Generating AI-powered executive narrative...</p>
    </div>`;

  try {
    const story = await generateAIDataStory(report, analysis);
    if (!story) {
      return false;
    }
    panel.innerHTML = `
      <div class="ai-badge-bar"><span class="ai-badge">AI-Generated</span> Powered by Azure OpenAI</div>
      ${story}`;
    return true;
  } catch (err) {
    console.error("AI Data Story error:", err);
    panel.innerHTML = "";
    showToast(`AI Story failed: ${err.message}`);
    return false;
  }
}

async function renderAIInsights(report, analysis) {
  const catalog = dashEls.insightsCatalog;
  if (!catalog) return false;

  if (!isAoaiConfigured()) return false;

  catalog.innerHTML = `
    <div class="ai-loading">
      <div class="ai-spinner"></div>
      <p>Generating AI-powered actionable insights...</p>
    </div>`;

  try {
    const insights = await generateAIInsights(report, analysis);
    if (!insights || !Array.isArray(insights) || !insights.length) {
      return false;
    }

    catalog.innerHTML = `
      <div class="ai-badge-bar"><span class="ai-badge">AI-Generated</span> ${insights.length} actionable insights from Azure OpenAI</div>
      ${insights.map((ins) => `
        <article class="insight-entry ai-insight">
          <h4>
            <span class="priority-badge ${(ins.priority || "medium").toLowerCase()}">${escapeHtml(ins.priority || "Medium")}</span>
            <span class="insight-type-badge">${escapeHtml(ins.type || "Insight")}</span>
            ${escapeHtml(ins.observation || "")}
          </h4>
          <dl>
            <dt>Evidence</dt><dd>${escapeHtml(ins.evidence || "")}</dd>
            <dt>Impact</dt><dd>${escapeHtml(ins.impact || "")}</dd>
            <dt>Action</dt><dd><strong>${escapeHtml(ins.action || "")}</strong></dd>
            <dt>Owner</dt><dd>${escapeHtml(ins.owner || "")}</dd>
            <dt>Timeline</dt><dd>${escapeHtml(ins.timeline || "")}</dd>
            <dt>Track</dt><dd>${escapeHtml(ins.kpi_to_track || "")}</dd>
          </dl>
        </article>
      `).join("")}`;
    return true;
  } catch (err) {
    console.error("AI Insights error:", err);
    catalog.innerHTML = "";
    showToast(`AI Insights failed: ${err.message}`);
    return false;
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", () => {
  globalThis.setTimeout(initAoaiConfigPanel, 10);
});

if (document.readyState !== "loading") {
  globalThis.setTimeout(initAoaiConfigPanel, 10);
}
