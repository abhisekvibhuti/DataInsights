# DataInsights

A lightweight browser-based BI tool that cleans raw CSV/Excel data, generates business insights, and renders a full interactive dashboard — now with optional **Azure OpenAI** integration for AI-powered narratives.

## Features

- **Login** — basic email/password authentication stored in browser local storage
- **CSV / Excel upload** — paste raw data or upload one or more `.csv` / `.xlsx` files; multiple files are merged automatically
- **Data cleanup** — removes duplicates and empty rows, standardizes numeric/date cells, fills missing values with smart defaults
- **Rule-based insights** — priority-ranked recommendations (churn, margin, conversion, etc.) derived from the cleaned dataset
- **Interactive BI Dashboard (Screen 4)**
  - Executive Overview, Trends & Variance, Segments, Drivers, and Actions & Story tabs
  - KPI cards, alerts panel, key influencers, Pareto analysis, correlation heatmap, scatter plots, and more
  - Dashboard-level filters by category dimension
  - CSV and PNG export
- **Azure OpenAI integration** — optional connection to Azure OpenAI for:
  - **AI Data Story** — structured executive narrative (summary, findings, risks, recommendations, monitoring plan)
  - **AI Actionable Insights** — typed insights (Strategic / Tactical / Risk / Opportunity / Quick Win) with owner, timeline, and KPI to track
  - Falls back to rule-based output when AI is not configured
- **Enhanced visualizations** — gradient fills, smooth animations, dark tooltips, rounded bar corners, radial scatter glows, doughnut charts, 80/20 Pareto mark lines, and hover effects across all charts

## Files

| File | Purpose |
|------|---------|
| `index.html` | Four-screen UI (Auth → Input → Results → Dashboard) |
| `styles.css` | Layout, cards, tables, dashboard components, AI panel styles |
| `app.js` | Local auth, CSV/Excel parsing, data cleanup, rule-based insight engine |
| `aoai.js` | Azure OpenAI configuration, API calls, AI story & insight generation |
| `dashboard.js` | Dashboard analysis engine, ECharts rendering, filters, export |

## Run it

Open `index.html` directly in a browser, or serve the folder with any static server. No build step required.

## Azure OpenAI setup (optional)

1. Open the dashboard (Screen 4) and click **Configure AI**
2. Enter your Azure OpenAI **endpoint**, **API key**, **deployment name**, and **API version**
3. Click **Save Configuration** — settings are stored in local storage
4. Re-generate the dashboard to see AI-powered Data Story and Actionable Insights

> The API key is stored in browser local storage and sent directly to your Azure OpenAI endpoint. Do not use this on shared or public machines.

## Notes

- Authentication is intentionally basic and stored in browser local storage.
- Rule-based insights use cleaned data and common metric names (revenue, expense, churn, conversion, customer, etc.).
- All Azure OpenAI calls use the Chat Completions API with `temperature: 0.4` for consistent, professional output.
- Charts are rendered with [Apache ECharts](https://echarts.apache.org/) v5.
