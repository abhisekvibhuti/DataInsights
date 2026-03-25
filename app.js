const STORAGE_KEYS = {
  accounts: "dataInsights.accounts",
  session: "dataInsights.session"
};

const state = {
  authMode: "login",
  currentUser: null,
  currentReport: null
};

const elements = {
  screens: {
    auth: document.getElementById("screen-auth"),
    input: document.getElementById("screen-input"),
    results: document.getElementById("screen-results"),
    dashboard: document.getElementById("screen-dashboard")
  },
  authForm: document.getElementById("authForm"),
  authTitle: document.getElementById("authTitle"),
  authSubtitle: document.getElementById("authSubtitle"),
  authSubmitButton: document.getElementById("authSubmitButton"),
  authHelperText: document.getElementById("authHelperText"),
  authModeButtons: Array.from(document.querySelectorAll("[data-auth-mode]")),
  emailInput: document.getElementById("emailInput"),
  passwordInput: document.getElementById("passwordInput"),
  csvFileInput: document.getElementById("csvFileInput"),
  fileLabel: document.getElementById("fileLabel"),
  fileListDisplay: document.getElementById("fileListDisplay"),
  csvTextarea: document.getElementById("csvTextarea"),
  analyzeButton: document.getElementById("analyzeButton"),
  clearUploadButton: document.getElementById("clearUploadButton"),
  sessionPanel: document.getElementById("sessionPanel"),
  sessionEmail: document.getElementById("sessionEmail"),
  logoutButton: document.getElementById("logoutButton"),
  backButton: document.getElementById("backButton"),
  summaryCards: document.getElementById("summaryCards"),
  headlineInsight: document.getElementById("headlineInsight"),
  insightList: document.getElementById("insightList"),
  previewTableWrapper: document.getElementById("previewTableWrapper"),
  toast: document.getElementById("toast")
};

initializeApp();

function initializeApp() {
  bindEvents();
  hydrateSession();
  updateAuthCopy();
  if (state.currentUser) {
    showScreen("input");
  } else {
    showScreen("auth");
  }
}

function bindEvents() {
  elements.authForm.addEventListener("submit", handleAuthSubmit);
  elements.authModeButtons.forEach((button) => {
    button.addEventListener("click", () => setAuthMode(button.dataset.authMode));
  });
  elements.csvFileInput.addEventListener("change", handleFileSelection);
  elements.analyzeButton.addEventListener("click", handleAnalyze);
  elements.clearUploadButton.addEventListener("click", handleClearUpload);
  elements.logoutButton.addEventListener("click", handleLogout);
  elements.backButton.addEventListener("click", () => showScreen("input"));
}

function hydrateSession() {
  const sessionEmail = localStorage.getItem(STORAGE_KEYS.session);
  if (!sessionEmail) {
    renderSessionPanel();
    return;
  }

  const existingAccount = getAccounts().find((account) => account.email === sessionEmail);
  if (!existingAccount) {
    localStorage.removeItem(STORAGE_KEYS.session);
    renderSessionPanel();
    return;
  }

  state.currentUser = { email: existingAccount.email };
  renderSessionPanel();
}

function setAuthMode(mode) {
  state.authMode = mode;
  elements.authModeButtons.forEach((button) => {
    const isActive = button.dataset.authMode === mode;
    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
  updateAuthCopy();
}

function updateAuthCopy() {
  const isSignup = state.authMode === "signup";
  elements.authTitle.textContent = isSignup ? "Create your account" : "Welcome back";
  elements.authSubtitle.textContent = isSignup
    ? "Create a simple account to start cleaning and analyzing data."
    : "Use your email and password to continue.";
  elements.authSubmitButton.textContent = isSignup ? "Create account" : "Log in";
  elements.authHelperText.textContent = isSignup
    ? "This basic demo keeps accounts in local browser storage only."
    : "Accounts are stored locally in your browser for this simple demo.";
}

function handleAuthSubmit(event) {
  event.preventDefault();
  const email = elements.emailInput.value.trim().toLowerCase();
  const password = elements.passwordInput.value.trim();

  if (!isValidEmail(email)) {
    showToast("Enter a valid email address.");
    return;
  }

  if (password.length < 6) {
    showToast("Password must be at least 6 characters.");
    return;
  }

  if (state.authMode === "signup") {
    createAccount(email, password);
    return;
  }

  loginUser(email, password);
}

function createAccount(email, password) {
  const accounts = getAccounts();
  const exists = accounts.some((account) => account.email === email);
  if (exists) {
    showToast("That email is already registered. Try logging in instead.");
    setAuthMode("login");
    return;
  }

  accounts.push({ email, password });
  localStorage.setItem(STORAGE_KEYS.accounts, JSON.stringify(accounts));
  startSession(email);
  showToast("Account created. You are ready to upload data.");
}

function loginUser(email, password) {
  const account = getAccounts().find((item) => item.email === email && item.password === password);
  if (!account) {
    showToast("Incorrect email or password.");
    return;
  }

  startSession(email);
  showToast("Logged in successfully.");
}

function startSession(email) {
  state.currentUser = { email };
  localStorage.setItem(STORAGE_KEYS.session, email);
  elements.authForm.reset();
  renderSessionPanel();
  showScreen("input");
}

function handleLogout() {
  state.currentUser = null;
  state.currentReport = null;
  localStorage.removeItem(STORAGE_KEYS.session);
  elements.csvFileInput.value = "";
  elements.fileLabel.textContent = "Drop CSV or Excel files, or click to browse";
  elements.fileListDisplay.innerHTML = "";
  elements.fileListDisplay.classList.add("hidden");
  elements.csvTextarea.value = "";
  renderSessionPanel();
  showScreen("auth");
}

function renderSessionPanel() {
  if (!state.currentUser) {
    elements.sessionPanel.classList.add("hidden");
    return;
  }

  elements.sessionEmail.textContent = state.currentUser.email;
  elements.sessionPanel.classList.remove("hidden");
}

async function handleFileSelection(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;

  const plural = files.length > 1 ? "files" : "file";
  elements.fileLabel.textContent = `${files.length} ${plural} selected`;
  renderFileList(files);

  const csvParts = [];
  for (const file of files) {
    try {
      const text = await readFileAsCsv(file);
      if (text) csvParts.push(text.trim());
    } catch {
      showToast(`Could not read "${file.name}". Skipping.`);
    }
  }

  if (!csvParts.length) {
    showToast("None of the files could be read.");
    return;
  }

  elements.csvTextarea.value = mergeFilesToCsv(csvParts);
  showToast(`${csvParts.length} ${csvParts.length > 1 ? "files" : "file"} loaded. Review or edit before analysis.`);
}

async function readFileAsCsv(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    return readExcelAsCsv(file);
  }
  return file.text();
}

async function readExcelAsCsv(file) {
  if (typeof XLSX === "undefined") {
    showToast("Excel library is still loading. Please try again in a moment.");
    return null;
  }
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return null;
  return XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
}

function buildUnifiedHeaders(datasets) {
  const headerSet = new Set();
  const unified = [];
  for (const ds of datasets) {
    for (const h of ds.headers) {
      const key = h.toLowerCase().trim();
      if (!headerSet.has(key)) { headerSet.add(key); unified.push(h); }
    }
  }
  return unified;
}

function mapRowToUnified(row, headerMap, unifiedHeaders) {
  const out = {};
  for (const uh of unifiedHeaders) {
    const src = headerMap[uh.toLowerCase().trim()];
    out[uh] = src ? (row[src] ?? "") : "";
  }
  return out;
}

function csvEscapeField(val) {
  const s = String(val ?? "");
  return s.includes(",") || s.includes('"') || s.includes("\n")
    ? '"' + s.replaceAll('"', '""') + '"'
    : s;
}

function mergeFilesToCsv(blocks) {
  if (blocks.length === 1) return blocks[0];

  const datasets = blocks.map((block) => parseCsv(block));
  const unifiedHeaders = buildUnifiedHeaders(datasets);

  const allRows = [];
  for (const ds of datasets) {
    const headerMap = {};
    ds.headers.forEach((h) => { headerMap[h.toLowerCase().trim()] = h; });
    for (const row of ds.rows) {
      allRows.push(mapRowToUnified(row, headerMap, unifiedHeaders));
    }
  }

  const csvLines = [unifiedHeaders.join(",")];
  for (const row of allRows) {
    csvLines.push(unifiedHeaders.map((h) => csvEscapeField(row[h])).join(","));
  }
  return csvLines.join("\n");
}

function renderFileList(files) {
  const container = elements.fileListDisplay;
  container.innerHTML = Array.from(files).map((f) => {
    const sizeKb = Math.ceil(f.size / 1024);
    const ext = f.name.split(".").pop().toUpperCase();
    return `<div class="file-list-item"><span class="file-badge">${escapeHtml(ext)}</span> <span>${escapeHtml(f.name)}</span> <span class="muted">(${sizeKb} KB)</span></div>`;
  }).join("");
  container.classList.remove("hidden");
}

function handleClearUpload() {
  elements.csvFileInput.value = "";
  elements.csvTextarea.value = "";
  elements.fileLabel.textContent = "Drop CSV or Excel files, or click to browse";
  elements.fileListDisplay.innerHTML = "";
  elements.fileListDisplay.classList.add("hidden");
  showToast("Upload section cleared.");
}

function handleAnalyze() {
  const rawInput = elements.csvTextarea.value.trim();
  if (!rawInput) {
    showToast("Paste CSV data or upload a CSV file first.");
    return;
  }

  elements.analyzeButton.disabled = true;
  elements.analyzeButton.textContent = "Cleaning data...";

  try {
    const parsed = parseCsv(rawInput);
    const report = cleanAndAnalyze(parsed.headers, parsed.rows);
    state.currentReport = report;
    renderResults(report);
    showScreen("results");
    showToast("Analysis ready.");
  } catch (error) {
    showToast(error.message || "The data could not be processed.");
  } finally {
    elements.analyzeButton.disabled = false;
    elements.analyzeButton.textContent = "Clean data and generate insights";
  }
}

function parseCsv(input) {
  const normalizedInput = input.replaceAll("\r\n", "\n").replaceAll("\r", "\n").trim();
  const lines = normalizedInput.split("\n").filter((line) => line.trim().length > 0);
  if (lines.length < 2) {
    throw new Error("Please provide a CSV with a header row and at least one data row.");
  }

  const delimiter = detectDelimiter(lines[0]);
  const matrix = parseDelimitedText(normalizedInput, delimiter).filter((row) =>
    row.some((cell) => String(cell).trim() !== "")
  );

  if (matrix.length < 2) {
    throw new Error("Please provide a CSV with a header row and at least one data row.");
  }

  const maxLength = Math.max(...matrix.map((row) => row.length));
  const headerRow = Array.from({ length: maxLength }, (_, index) => matrix[0][index] || `Column ${index + 1}`);
  const headers = uniquifyHeaders(headerRow.map((header, index) => sanitizeHeader(header, index)));
  const rows = matrix.slice(1).map((row) => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = String(row[index] ?? "");
    });
    return record;
  });

  return { headers, rows };
}

function detectDelimiter(firstLine) {
  const candidates = [",", ";", "\t", "|"];
  const counts = candidates.map((delimiter) => ({
    delimiter,
    count: (firstLine.match(new RegExp(escapeRegExp(delimiter), "g")) || []).length
  }));
  counts.sort((left, right) => right.count - left.count);
  return counts[0].count > 0 ? counts[0].delimiter : ",";
}

function parseDelimitedText(text, delimiter) {
  const state = {
    rows: [],
    row: [],
    cell: "",
    inQuotes: false
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (consumeEscapedQuote(state, character, nextCharacter)) {
      index += 1;
      continue;
    }

    if (toggleQuoteState(state, character)) {
      continue;
    }

    if (pushCellOnDelimiter(state, character, delimiter)) {
      continue;
    }

    if (pushRowOnNewline(state, character)) {
      continue;
    }

    appendCharacter(state, character);
  }

  finalizeParsedText(state);
  return state.rows;
}

function consumeEscapedQuote(state, character, nextCharacter) {
  if (character !== '"' || !state.inQuotes || nextCharacter !== '"') {
    return false;
  }

  state.cell += '"';
  return true;
}

function toggleQuoteState(state, character) {
  if (character !== '"') {
    return false;
  }

  state.inQuotes = !state.inQuotes;
  return true;
}

function pushCellOnDelimiter(state, character, delimiter) {
  if (character !== delimiter || state.inQuotes) {
    return false;
  }

  state.row.push(state.cell);
  state.cell = "";
  return true;
}

function pushRowOnNewline(state, character) {
  if (character !== "\n" || state.inQuotes) {
    return false;
  }

  state.row.push(state.cell);
  state.rows.push(state.row);
  state.row = [];
  state.cell = "";
  return true;
}

function appendCharacter(state, character) {
  if (character !== "\r") {
    state.cell += character;
  }
}

function finalizeParsedText(state) {
  state.row.push(state.cell);
  state.rows.push(state.row);
}

function cleanAndAnalyze(headers, sourceRows) {
  const profiles = inferProfiles(headers, sourceRows);
  const cleanupStats = {
    rowsReceived: sourceRows.length,
    emptyRowsRemoved: 0,
    duplicateRowsRemoved: 0,
    cellsStandardized: 0,
    missingValuesFilled: 0
  };

  const normalizedRows = sourceRows.map((row) => normalizeRow(row, profiles, cleanupStats));
  const nonEmptyRows = normalizedRows.filter((row) => {
    const hasValue = headers.some((header) => {
      const value = row[header];
      if (value === null || value === undefined) {
        return false;
      }
      if (typeof value === "number") {
        return true;
      }
      return String(value).trim() !== "";
    });

    if (!hasValue) {
      cleanupStats.emptyRowsRemoved += 1;
    }

    return hasValue;
  });

  const uniqueRows = [];
  const seenRows = new Set();
  nonEmptyRows.forEach((row) => {
    const signature = headers
      .map((header) => {
        const value = row[header];
        return value === null || value === undefined ? "" : String(value);
      })
      .join("||");

    if (seenRows.has(signature)) {
      cleanupStats.duplicateRowsRemoved += 1;
      return;
    }

    seenRows.add(signature);
    uniqueRows.push(row);
  });

  if (uniqueRows.length === 0) {
    throw new Error("No usable rows remained after cleanup. Please review the CSV format.");
  }

  fillMissingValues(uniqueRows, profiles, cleanupStats);

  const insightContext = buildInsightContext(headers, uniqueRows, profiles, cleanupStats);
  return {
    headers,
    rows: uniqueRows,
    profiles,
    cleanupStats,
    summaryCards: buildSummaryCards(uniqueRows, cleanupStats, insightContext),
    headline: insightContext.headline,
    bullets: insightContext.bullets,
    previewRows: uniqueRows.slice(0, 8)
  };
}

function inferProfiles(headers, rows) {
  const profiles = {};

  headers.forEach((header) => {
    const rawValues = rows
      .map((row) => String(row[header] ?? "").trim())
      .filter((value) => value !== "");

    const numericMatches = rawValues.filter((value) => tryParseNumber(value) !== null).length;
    const dateMatches = rawValues.filter((value) => tryNormalizeDate(value) !== null).length;

    const numericShare = rawValues.length ? numericMatches / rawValues.length : 0;
    const dateShare = rawValues.length ? dateMatches / rawValues.length : 0;

    let type = "text";
    if (numericShare >= 0.7 && rawValues.length > 0) {
      type = "number";
    } else if (dateShare >= 0.7 && rawValues.length > 0) {
      type = "date";
    }

    profiles[header] = {
      type,
      isRate: /rate|percent|percentage|ctr|cvr|open.rate/i.test(header),
      isRevenue: /revenue|sales|mrr|arr|income|gmv|bookings|gross.revenue|net.revenue/i.test(header),
      isExpense: /cost|expense|spend|cpa|cac|budget|opex|cogs/i.test(header),
      isProfit: /profit|margin|ebitda|gross.profit|net.income|noi/i.test(header),
      isChurn: /churn|cancel|attrition|lost|churned/i.test(header),
      isLead: /lead|visitor|traffic|pipeline|opportunity|prospect/i.test(header),
      isCustomer: /customer|client|account|user|subscriber/i.test(header),
      isOrder: /order|transaction|purchase|deal/i.test(header),
      isConversion: /conversion|win.rate|close.rate|close_rate|conv.rate/i.test(header),
      isLtv: /ltv|lifetime.value|clv|customer.value/i.test(header),
      isNps: /nps|net.promoter|satisfaction|csat|score/i.test(header),
      isCategory: /channel|segment|source|campaign|product|region|industry|team|cohort|tier/i.test(header)
    };
  });

  return profiles;
}

function normalizeRow(row, profiles, cleanupStats) {
  const normalized = {};

  Object.keys(profiles).forEach((header) => {
    const rawValue = String(row[header] ?? "");
    const trimmedValue = collapseWhitespace(rawValue);
    let nextValue = trimmedValue;

    if (profiles[header].type === "number") {
      const parsedNumber = tryParseNumber(trimmedValue);
      nextValue = parsedNumber;
    } else if (profiles[header].type === "date") {
      nextValue = tryNormalizeDate(trimmedValue) ?? trimmedValue;
    }

    const comparableNextValue = nextValue === null ? "" : String(nextValue);
    if (trimmedValue !== comparableNextValue && !(trimmedValue === "" && comparableNextValue === "")) {
      cleanupStats.cellsStandardized += 1;
    }

    normalized[header] = nextValue;
  });

  return normalized;
}

function fillMissingValues(rows, profiles, cleanupStats) {
  Object.keys(profiles).forEach((header) => {
    const profile = profiles[header];

    if (profile.type === "number") {
      const numericValues = rows
        .map((row) => row[header])
        .filter((value) => typeof value === "number" && !Number.isNaN(value));
      const fallbackValue = numericValues.length ? computeMedian(numericValues) : 0;

      rows.forEach((row) => {
        if (row[header] === null || row[header] === "" || Number.isNaN(row[header])) {
          row[header] = roundNumber(fallbackValue);
          cleanupStats.missingValuesFilled += 1;
        }
      });
      return;
    }

    rows.forEach((row) => {
      const value = row[header];
      if (value === null || value === undefined || String(value).trim() === "") {
        row[header] = "Unknown";
        cleanupStats.missingValuesFilled += 1;
      }
    });
  });
}

// ─── Insight pipeline ─────────────────────────────────────────────────────────
// Priority order (first match wins):
//   1. Low row count  – dataset too small to trust
//   2. Data quality   – too many dirty rows → fix capture first
//   3. Explicit profit column – use it directly if present
//   4. Churn           – most destructive lever if high
//   5. Margin          – revenue vs expense squeeze
//   6. Conversion      – funnel breakdown
//   7. CAC efficiency  – spend per customer / order
//   8. Revenue concentration by category – double-down signal
//   9. Lead / pipeline gap – top-of-funnel thin
//  10. NPS / satisfaction – simmering customer health risk
//  11. Default         – generic growth experiment prompt

function buildInsightContext(headers, rows, profiles, cleanupStats) {
  const context = createInsightContext(headers, rows, profiles, cleanupStats);

  return (
    getLowRowCountInsight(context)
    || getQualityInsight(context)
    || getProfitInsight(context)
    || getChurnInsight(context)
    || getMarginInsight(context)
    || getConversionInsight(context)
    || getCacEfficiencyInsight(context)
    || getRevenueCategoryInsight(context)
    || getLeadGapInsight(context)
    || getNpsInsight(context)
    || createDefaultInsight(context)
  );
}

function createInsightContext(headers, rows, profiles, cleanupStats) {
  const numericStats = buildNumericStats(headers, rows, profiles);
  const revenueHeader = findHeader(headers, profiles, (p) => p.isRevenue);
  const expenseHeader = findHeader(headers, profiles, (p) => p.isExpense);
  const profitHeader = findHeader(headers, profiles, (p) => p.isProfit);
  const churnHeader = findHeader(headers, profiles, (p) => p.isChurn);
  const conversionHeader = findHeader(headers, profiles, (p) => p.isConversion);
  const rateHeader = conversionHeader || findHeader(headers, profiles, (p) => p.isRate && !p.isChurn);
  const customerHeader = findHeader(headers, profiles, (p) => p.isCustomer);
  const orderHeader = findHeader(headers, profiles, (p) => p.isOrder);
  const leadHeader = findHeader(headers, profiles, (p) => p.isLead);
  const npsHeader = findHeader(headers, profiles, (p) => p.isNps);
  const categoryHeader = findHeader(headers, profiles, (p) => p.isCategory)
    || findHeader(headers, profiles, (p) => p.type === "text");

  // Build descriptive data bullets that reflect what the data actually contains
  const dataBullets = buildDataBullets(numericStats, revenueHeader, customerHeader, rateHeader, churnHeader);

  const baseBullets = [
    `Cleaned ${rows.length} usable rows — removed ${cleanupStats.duplicateRowsRemoved} duplicates and ${cleanupStats.emptyRowsRemoved} empty rows.`,
    cleanupStats.cellsStandardized + cleanupStats.missingValuesFilled > 0
      ? `Standardized ${cleanupStats.cellsStandardized} cells and filled ${cleanupStats.missingValuesFilled} missing values with smart defaults.`
      : "No missing values found — dataset looks well-formed.",
    ...dataBullets
  ];

  return {
    headers, rows, profiles, cleanupStats, numericStats,
    revenueHeader, expenseHeader, profitHeader,
    churnHeader, conversionHeader, rateHeader,
    customerHeader, orderHeader, leadHeader, npsHeader, categoryHeader,
    baseBullets
  };
}

// Derives 1–2 key data facts to include in every insight's bullet list
function buildDataBullets(numericStats, revenueHeader, customerHeader, rateHeader, churnHeader) {
  const bullets = [];

  if (revenueHeader && numericStats[revenueHeader]) {
    const total = numericStats[revenueHeader].sum;
    bullets.push(`Total ${revenueHeader}: ${formatCurrency(total)}.`);
  }

  if (customerHeader && numericStats[customerHeader]) {
    const total = numericStats[customerHeader].sum;
    bullets.push(`Total ${customerHeader}: ${formatCompactNumber(total)}.`);
  }

  if (rateHeader && numericStats[rateHeader] && rateHeader !== churnHeader) {
    const avg = numericStats[rateHeader].average;
    const normalized = avg <= 1 ? avg * 100 : avg;
    bullets.push(`Average ${rateHeader}: ${formatRate(normalized)}.`);
  }

  return bullets;
}

// ── Individual insight detectors ──────────────────────────────────────────────

function getLowRowCountInsight(context) {
  if (context.rows.length >= 5) {
    return null;
  }

  return finalizeInsight(
    context,
    "Too few data points for reliable patterns: gather more rows before acting on this analysis.",
    [
      `Only ${context.rows.length} usable row${context.rows.length === 1 ? "" : "s"} after cleanup — trends need at least 5–10 rows to be meaningful.`,
      "Consider exporting a longer date range, adding more segments, or checking that your CSV includes all expected rows."
    ]
  );
}

function getQualityInsight(context) {
  const ratio = calculateQualityIssueRatio(context.cleanupStats);
  if (ratio <= 0.2) {
    return null;
  }

  return finalizeInsight(
    context,
    "Data quality is the bottleneck: fix how data is captured before drawing conclusions or scaling spend.",
    [
      `${Math.round(ratio * 100)}% of incoming rows were duplicate or empty — that level of noise makes any trend unreliable.`,
      "Make key fields mandatory at the source, add input validation, and agree on naming conventions across channels or teams."
    ]
  );
}

function getProfitInsight(context) {
  if (!context.profitHeader || !context.numericStats[context.profitHeader]) {
    return null;
  }

  const stats = context.numericStats[context.profitHeader];
  const profitTotal = stats.sum;
  const profitAvg = stats.average;

  if (profitTotal > 0 && profitAvg > 0) {
    // Good profit — surface concentration opportunity
    const categoryPerf = context.categoryHeader
      ? aggregateByCategory(context.rows, context.categoryHeader, context.profitHeader)
      : [];
    if (categoryPerf.length >= 2) {
      const [top, ...rest] = categoryPerf;
      const bottom = rest.at(-1);
      return finalizeInsight(
        context,
        `Profit is positive — protect it by doubling down on ${top.name} and reviewing ${bottom.name}.`,
        [
          `${top.name} drives ${formatCurrency(top.total)} in ${context.profitHeader}; ${bottom.name} contributes only ${formatCurrency(bottom.total)}.`,
          `Shift discretionary budget from ${bottom.name} toward ${top.name} or test a price/cost improvement in ${bottom.name} before cutting it.`
        ]
      );
    }

    return finalizeInsight(
      context,
      `Profit is positive at ${formatCurrency(profitTotal)} — now focus on margin expansion rather than cost cuts.`,
      [
        "Identify the one input cost that makes the largest dent in margin and negotiate or automate it first.",
        "Run a small price sensitivity test before assuming the ceiling has been reached."
      ]
    );
  }

  // Profit is zero or negative
  return finalizeInsight(
    context,
    `${context.profitHeader} is ${profitTotal <= 0 ? "negative or zero" : "thin"}: the immediate priority is cutting cost before growing revenue.`,
    [
      `Total ${context.profitHeader}: ${formatCurrency(profitTotal)}. Every new dollar of revenue at current margins widens the hole.`,
      "Audit the top three cost lines, cut the one with the worst return first, then re-evaluate growth spend once profit turns positive."
    ]
  );
}

function getChurnInsight(context) {
  if (!context.churnHeader || !context.numericStats[context.churnHeader]) {
    return null;
  }

  const avg = context.numericStats[context.churnHeader].average;
  const normalized = normalizeRateValue(avg, context.profiles[context.churnHeader]);

  if (normalized < 5) {
    return null; // healthy churn — not the priority signal
  }

  let severity = "elevated";
  if (normalized >= 15) {
    severity = "critically high";
  } else if (normalized >= 10) {
    severity = "high";
  }
  const urgency = normalized >= 15
    ? "Stop all growth spend until retention stabilizes — new customers cannot offset this loss rate."
    : "Prioritize retention over acquisition until churn drops below 5%.";

  return finalizeInsight(
    context,
    `Churn is ${severity} at ${formatRate(normalized)} — fix retention before spending more on growth.`,
    [
      "Run a short exit survey or call 5 recently churned customers to identify the single most common reason they left.",
      urgency,
      context.categoryHeader
        ? `Break ${context.churnHeader} down by ${context.categoryHeader} — the worst-performing segment is almost always the fix priority.`
        : "Segment churn by cohort or signup date to see if it is worsening, stable, or improving over time."
    ]
  );
}

function getMarginInsight(context) {
  if (!context.revenueHeader || !context.expenseHeader) {
    return null;
  }

  const totalRevenue = context.numericStats[context.revenueHeader]?.sum ?? 0;
  const totalExpense = context.numericStats[context.expenseHeader]?.sum ?? 0;
  if (totalRevenue <= 0) {
    return null;
  }

  const margin = (totalRevenue - totalExpense) / totalRevenue;

  if (margin >= 0.25) {
    return null; // healthy — not the priority signal
  }

  const marginPct = formatRate(margin * 100);
  const isNegative = margin < 0;

  return finalizeInsight(
    context,
    isNegative
      ? `Spend exceeds revenue: the business is operating at a loss and cost control is the only immediate lever.`
      : `Gross margin is thin at ${marginPct} — protect it before scaling ad or headcount spend.`,
    [
      `Revenue: ${formatCurrency(totalRevenue)} | Expenses: ${formatCurrency(totalExpense)} | Net: ${formatCurrency(totalRevenue - totalExpense)}.`,
      isNegative
        ? "Identify which cost buckets are largest, cut or defer the lowest-return one immediately, and set a break-even milestone."
        : "Target a 30–40% gross margin before reinvesting heavily in growth channels.",
      context.categoryHeader
        ? `Look at margin per ${context.categoryHeader} — one segment likely drives most of the waste.`
        : "Break expenses by category to find the one line with the worst revenue-to-cost return."
    ]
  );
}

function getConversionInsight(context) {
  const header = context.conversionHeader || context.rateHeader;
  if (!header || !context.numericStats[header]) {
    return null;
  }

  const avg = context.numericStats[header].average;
  const normalized = normalizeRateValue(avg, context.profiles[header]);

  if (normalized >= 3) {
    return null; // decent conversion — not the first priority
  }

  const isVeryLow = normalized < 1;

  return finalizeInsight(
    context,
    `Conversion is ${isVeryLow ? "critically low" : "below target"} at ${formatRate(normalized)} — the funnel is leaking before you even count acquisition cost.`,
    [
      "Map every step of the funnel and find where the largest drop-off happens — that is the only step worth fixing right now.",
      isVeryLow
        ? "A conversion rate below 1% usually points to a message–market mismatch or a broken step in the flow, not just a UI issue."
        : "Run one focused A/B test on the highest-drop-off step. Even a 0.5pp lift compounds meaningfully at scale.",
      context.categoryHeader
        ? `Compare ${header} across ${context.categoryHeader} — often one segment drags the average down while others are already healthy.`
        : "Segment by traffic source or audience cohort; rarely is the conversion problem uniform across all segments."
    ]
  );
}

function getCacEfficiencyInsight(context) {
  // CAC efficiency: expense / (customers + orders). Only fires when both exist and no earlier rule fired.
  const volumeHeader = context.customerHeader || context.orderHeader;
  if (!context.expenseHeader || !volumeHeader) {
    return null;
  }

  const totalSpend = context.numericStats[context.expenseHeader]?.sum ?? 0;
  const totalVolume = context.numericStats[volumeHeader]?.sum ?? 0;
  if (totalSpend <= 0 || totalVolume <= 0) {
    return null;
  }

  const cac = totalSpend / totalVolume;

  // Only surface this if there is no revenue to compare against (margin insight already covered that case)
  if (context.revenueHeader) {
    return null;
  }

  return finalizeInsight(
    context,
    `Acquisition cost is ${formatCurrency(cac)} per ${volumeHeader} — benchmark this against lifetime value before increasing spend.`,
    [
      `Total ${context.expenseHeader}: ${formatCurrency(totalSpend)} across ${formatCompactNumber(totalVolume)} ${volumeHeader}.`,
      "If LTV data is not yet tracked, start there — without it, every spend decision is a guess.",
      context.categoryHeader
        ? `Calculate cost per ${volumeHeader} by ${context.categoryHeader} — the most efficient channel is where the next budget dollar should go.`
        : "Compare acquisition cost month-over-month; a rising CAC with flat volume is an early warning of channel saturation."
    ]
  );
}

function getRevenueCategoryInsight(context) {
  if (!context.categoryHeader || !context.revenueHeader) {
    return null;
  }

  const categoryPerf = aggregateByCategory(
    context.rows, context.categoryHeader, context.revenueHeader
  );

  if (categoryPerf.length < 2) {
    return null; // need at least two categories for a useful comparison
  }

  const total = categoryPerf.reduce((sum, item) => sum + item.total, 0);
  if (total <= 0) {
    return null;
  }

  const [top, ...rest] = categoryPerf;
  const bottom = rest.at(-1);
  const topShare = top.total / total;
  const bottomShare = bottom.total / total;

  const isHighlyConcentrated = topShare >= 0.5;
  const headline = isHighlyConcentrated
    ? `${top.name} drives ${formatRate(topShare * 100)} of revenue — high concentration is a risk and an opportunity.`
    : `${top.name} leads revenue, but the gap to ${bottom.name} is worth acting on.`;

  return finalizeInsight(context, headline, [
    `${top.name}: ${formatCurrency(top.total)} (${formatRate(topShare * 100)}) | ${bottom.name}: ${formatCurrency(bottom.total)} (${formatRate(bottomShare * 100)}).`,
    isHighlyConcentrated
      ? `Invest to defend and grow ${top.name}, but start one experiment in the next-best segment to reduce single-source dependency.`
      : `Run a small budget test in ${top.name} to see if the lead is scalable, and evaluate whether ${bottom.name} is worth continuing.`,
    rest.length >= 2
      ? `There are ${categoryPerf.length} segments total — rank them by revenue per unit of effort and cut the bottom quartile if resources are constrained.`
      : `With only two segments, the decision is simple: invest more in ${top.name} while testing one improvement in ${bottom.name}.`
  ]);
}

function getLeadGapInsight(context) {
  if (!context.leadHeader || !context.numericStats[context.leadHeader]) {
    return null;
  }

  const leadStats = context.numericStats[context.leadHeader];
  const volumeHeader = context.customerHeader || context.orderHeader;
  if (!volumeHeader || !context.numericStats[volumeHeader]) {
    return null;
  }

  const totalLeads = leadStats.sum;
  const totalCustomers = context.numericStats[volumeHeader].sum;
  if (totalLeads <= 0 || totalCustomers <= 0) {
    return null;
  }

  const leadConversion = totalCustomers / totalLeads;
  if (leadConversion >= 0.15) {
    return null; // reasonable lead-to-customer ratio — not the priority signal
  }

  return finalizeInsight(
    context,
    `Lead-to-customer conversion is ${formatRate(leadConversion * 100)} — the top of the funnel is generating volume but not results.`,
    [
      `${formatCompactNumber(totalLeads)} leads produced ${formatCompactNumber(totalCustomers)} ${volumeHeader} — a ${formatRate(leadConversion * 100)} conversion rate.`,
      "Check lead quality before increasing acquisition volume: more low-quality leads makes the problem worse, not better.",
      "Qualify leads earlier in the funnel with a short survey or scoring model, then focus sales effort on the highest-intent cohort."
    ]
  );
}

function getNpsInsight(context) {
  if (!context.npsHeader || !context.numericStats[context.npsHeader]) {
    return null;
  }

  const avg = context.numericStats[context.npsHeader].average;
  // NPS is on a -100 to +100 scale; satisfaction/CSAT is often 0–10 or 0–100
  // Only fire as a warning if clearly low
  const isNpsScale = avg >= -100 && avg <= 100 && (avg < 0 || avg > 10);
  if (!isNpsScale) {
    return null;
  }

  if (avg >= 30) {
    return null; // acceptable NPS — not the top priority
  }

  const label = avg < 0 ? "negative" : "below the healthy threshold of 30";

  return finalizeInsight(
    context,
    `Customer sentiment is ${label} at ${roundNumber(avg)} — unhappy customers churn faster and refer less, compounding every other problem.`,
    [
      "Survey the detractors (score 0–6) directly — one short open-ended question about their biggest frustration is enough to find the pattern.",
      "Prioritize fixing the top detractor complaint before launching any new feature or growth campaign.",
      "NPS improvements compound: each point gained typically correlates with measurable retention and referral lift."
    ]
  );
}

function createDefaultInsight(context) {
  const extraBullets = [];

  // Add the strongest numeric signal available as a closing bullet
  const bestNumericHeader = [
    context.revenueHeader,
    context.customerHeader,
    context.leadHeader
  ].find((h) => h && context.numericStats[h]);

  if (bestNumericHeader) {
    const { sum, max, min } = context.numericStats[bestNumericHeader];
    extraBullets.push(
      `${bestNumericHeader} ranges from ${formatPlainNumber(min)} to ${formatPlainNumber(max)}, totalling ${formatPlainNumber(sum)}.`
    );
  }

  extraBullets.push(
    "Identify the one segment, channel, or product with the best return on effort and run a single focused improvement experiment this week."
  );

  return finalizeInsight(
    context,
    "No single dominant risk signal found — focus on scaling the top-performing segment with one measurable experiment.",
    extraBullets
  );
}

function finalizeInsight(context, headline, extraBullets = []) {
  return {
    headline,
    bullets: [...context.baseBullets, ...extraBullets]
  };
}

function calculateQualityIssueRatio(cleanupStats) {
  if (!cleanupStats.rowsReceived) {
    return 0;
  }

  return (cleanupStats.duplicateRowsRemoved + cleanupStats.emptyRowsRemoved) / cleanupStats.rowsReceived;
}

function normalizeRateValue(value, profile) {
  return profile?.isRate && value <= 1 ? value * 100 : value;
}

function buildNumericStats(headers, rows, profiles) {
  const stats = {};

  headers.forEach((header) => {
    if (profiles[header].type !== "number") {
      return;
    }

    const values = rows
      .map((row) => row[header])
      .filter((value) => typeof value === "number" && !Number.isNaN(value));

    if (!values.length) {
      return;
    }

    const sum = values.reduce((total, value) => total + value, 0);
    stats[header] = {
      sum,
      average: sum / values.length,
      min: Math.min(...values),
      max: Math.max(...values),
      median: computeMedian(values)
    };
  });

  return stats;
}

function buildSummaryCards(rows, cleanupStats, insightContext) {
  const totalFixes = cleanupStats.cellsStandardized + cleanupStats.missingValuesFilled;
  const totalIssues = cleanupStats.duplicateRowsRemoved + cleanupStats.emptyRowsRemoved + totalFixes;
  const cleanScore = cleanupStats.rowsReceived > 0
    ? Math.round(Math.max(0, 100 - (totalIssues / (cleanupStats.rowsReceived * 5)) * 100))
    : 100;

  return [
    {
      title: "Usable rows",
      value: formatCompactNumber(rows.length),
      description: `${cleanupStats.duplicateRowsRemoved} duplicates and ${cleanupStats.emptyRowsRemoved} empty rows removed from ${cleanupStats.rowsReceived} incoming.`
    },
    {
      title: "Data health score",
      value: `${cleanScore}/100`,
      description: `${cleanupStats.cellsStandardized} cells standardized, ${cleanupStats.missingValuesFilled} gaps filled with smart defaults.`
    },
    {
      title: "Priority insight",
      value: extractTopicLabel(insightContext.headline),
      description: insightContext.headline
    }
  ];
}

// Extract a short 2–3 word topic from the headline (e.g. "Churn", "Margin", "Conversion")
function extractTopicLabel(headline) {
  const lower = headline.toLowerCase();
  if (/churn|retention|cancel/.test(lower)) return "Churn & Retention";
  if (/profit/.test(lower)) return "Profitability";
  if (/margin|spend|expense|loss/.test(lower)) return "Margin & Cost";
  if (/conversion|funnel|drop/.test(lower)) return "Conversion";
  if (/data quality|dirty|cleanup|noise|capture/.test(lower)) return "Data Quality";
  if (/lead|pipeline|top.of/.test(lower)) return "Lead Pipeline";
  if (/sentiment|nps|satisfaction/.test(lower)) return "Customer Sentiment";
  if (/concentration|double down|single.source/.test(lower)) return "Revenue Mix";
  if (/acquisition|cac/.test(lower)) return "Acquisition Cost";
  if (/too few|small dataset/.test(lower)) return "Low Data Volume";
  // Generic fallback: first 3 meaningful words
  const words = headline.split(" ").filter((w) => w.length > 3).slice(0, 3);
  return words.join(" ") || "Growth";
}

function renderResults(report) {
  elements.summaryCards.innerHTML = report.summaryCards
    .map(
      (card, index) => `
        <article class="summary-card${index === 2 ? " insight-card" : ""}">
          <h3>${escapeHtml(card.title)}</h3>
          <strong>${escapeHtml(card.value)}</strong>
          <p>${escapeHtml(card.description)}</p>
        </article>
      `
    )
    .join("");

  elements.headlineInsight.textContent = report.headline;
  elements.insightList.innerHTML = report.bullets
    .map((bullet) => `<li>${escapeHtml(bullet)}</li>`)
    .join("");

  renderPreviewTable(report.headers, report.previewRows, report.profiles);
}

function renderPreviewTable(headers, rows, profiles) {
  if (!rows.length) {
    elements.previewTableWrapper.innerHTML = "<p class=\"muted\">No rows to preview.</p>";
    return;
  }

  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = rows
    .map((row) => {
      const cells = headers
        .map((header) => `<td>${escapeHtml(formatCellValue(row[header], profiles[header]))}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  elements.previewTableWrapper.innerHTML = `
    <table>
      <thead>
        <tr>${head}</tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  `;
}

function showScreen(screenName) {
  Object.entries(elements.screens).forEach(([key, screen]) => {
    screen.classList.toggle("active", key === screenName);
  });
}

function getAccounts() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.accounts) || "[]");
  } catch {
    return [];
  }
}

function findHeader(headers, profiles, predicate) {
  return headers.find((header) => predicate(profiles[header])) || null;
}

function aggregateByCategory(rows, categoryHeader, valueHeader) {
  const bucket = new Map();

  rows.forEach((row) => {
    const category = String(row[categoryHeader] || "Unknown");
    const value = Number(row[valueHeader]);
    bucket.set(category, (bucket.get(category) || 0) + (Number.isFinite(value) ? value : 0));
  });

  return Array.from(bucket.entries())
    .map(([name, total]) => ({ name, total }))
    .sort((left, right) => right.total - left.total);
}

function tryParseNumber(value) {
  if (!value) {
    return null;
  }

  const normalized = String(value).replaceAll(/[,$£€\s]/g, "");
  const withoutPercent = normalized.endsWith("%") ? normalized.slice(0, -1) : normalized;

  if (!/^[-+]?\d*\.?\d+$/.test(withoutPercent)) {
    return null;
  }

  const parsed = Number(withoutPercent);
  return Number.isFinite(parsed) ? roundNumber(parsed) : null;
}

function tryNormalizeDate(value) {
  if (!value || !/[/-]/.test(value)) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sanitizeHeader(header, index) {
  const value = collapseWhitespace(header);
  return value || `Column ${index + 1}`;
}

function collapseWhitespace(value) {
  return String(value ?? "").replaceAll(/\s+/g, " ").trim();
}

function uniquifyHeaders(headers) {
  const usage = new Map();
  return headers.map((header) => {
    const count = (usage.get(header) || 0) + 1;
    usage.set(header, count);
    return count === 1 ? header : `${header} ${count}`;
  });
}

function computeMedian(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return roundNumber((sorted[middle - 1] + sorted[middle]) / 2);
  }
  return roundNumber(sorted[middle]);
}

function roundNumber(value) {
  return Number(Number(value).toFixed(2));
}

function formatCellValue(value, profile) {
  if (typeof value === "number") {
    if (profile?.isRevenue || profile?.isExpense) {
      return formatCurrency(value);
    }
    if (profile?.isRate) {
      const normalized = value <= 1 ? value * 100 : value;
      return formatRate(normalized);
    }
    return formatPlainNumber(value);
  }

  return String(value);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(value || 0);
}

function formatRate(value) {
  return `${roundNumber(value)}%`;
}

function formatPlainNumber(value) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value % 1 === 0 ? 0 : 2
  }).format(value);
}

function formatCompactNumber(value) {
  return new Intl.NumberFormat("en-US", {
    notation: value >= 1000 ? "compact" : "standard",
    maximumFractionDigits: 1
  }).format(value || 0);
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.remove("hidden");
  globalThis.clearTimeout(showToast.timeoutId);
  showToast.timeoutId = globalThis.setTimeout(() => {
    elements.toast.classList.add("hidden");
  }, 3200);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeRegExp(value) {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}
