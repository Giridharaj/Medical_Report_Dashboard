/**
 * Medical Reports Dashboard — parses medical_reports_5000.csv
 * Columns: Patient_ID, Patient Name, BMI, BP report, Glucose level, Cholesterol level
 */

const COL = {
  id: "Patient_ID",
  name: "Patient Name",
  bmi: "BMI",
  bp: "BP report",
  glucose: "Glucose level",
  cholesterol: "Cholesterol level",
};

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const header = lines[0].split(",").map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = [];
    let cur = "";
    let inQuotes = false;
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (c === '"') inQuotes = !inQuotes;
      else if (c === "," && !inQuotes) {
        cells.push(cur.trim());
        cur = "";
      } else cur += c;
    }
    cells.push(cur.trim());
    const obj = {};
    header.forEach((h, idx) => {
      obj[h] = cells[idx] ?? "";
    });
    rows.push(obj);
  }
  return rows;
}

function parseBP(bpStr) {
  if (!bpStr || typeof bpStr !== "string") return { sys: NaN, dia: NaN };
  const m = bpStr.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return { sys: NaN, dia: NaN };
  return { sys: Number(m[1]), dia: Number(m[2]) };
}

function bmiCategory(bmi) {
  if (Number.isNaN(bmi)) return "Unknown";
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Normal";
  if (bmi < 30) return "Overweight";
  return "Obese";
}

function glucoseFlag(g) {
  if (Number.isNaN(g)) return { label: "—", cls: "" };
  if (g < 100) return { label: "Normal", cls: "badge-ok" };
  if (g < 126) return { label: "Elevated", cls: "badge-warn" };
  return { label: "High", cls: "badge-risk" };
}

function cholesterolFlag(c) {
  if (Number.isNaN(c)) return { label: "—", cls: "" };
  if (c < 200) return { label: "Desirable", cls: "badge-ok" };
  if (c < 240) return { label: "Borderline", cls: "badge-warn" };
  return { label: "High", cls: "badge-risk" };
}

function bpFlag(sys, dia) {
  if (Number.isNaN(sys) || Number.isNaN(dia)) return { label: "—", cls: "" };
  if (sys < 120 && dia < 80) return { label: "Normal", cls: "badge-ok" };
  if (sys < 130 && dia < 80) return { label: "Elevated", cls: "badge-warn" };
  if (sys < 140 || dia < 90) return { label: "Stage 1", cls: "badge-warn" };
  return { label: "Stage 2+", cls: "badge-risk" };
}

function normalizeRow(raw) {
  const bmi = parseFloat(String(raw[COL.bmi]).replace(/,/g, ""));
  const glucose = parseFloat(String(raw[COL.glucose]).replace(/,/g, ""));
  const cholesterol = parseFloat(String(raw[COL.cholesterol]).replace(/,/g, ""));
  const { sys, dia } = parseBP(String(raw[COL.bp] ?? ""));
  return {
    id: raw[COL.id],
    name: raw[COL.name],
    bmi,
    bmiCat: bmiCategory(bmi),
    bp: raw[COL.bp],
    sys,
    dia,
    glucose,
    cholesterol,
    glucoseF: glucoseFlag(glucose),
    cholF: cholesterolFlag(cholesterol),
    bpF: bpFlag(sys, dia),
  };
}

function mean(arr) {
  const v = arr.filter((x) => !Number.isNaN(x));
  if (!v.length) return NaN;
  return v.reduce((a, b) => a + b, 0) / v.length;
}

function percentile(sorted, p) {
  if (!sorted.length) return NaN;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeStats(patients) {
  const bmis = patients.map((p) => p.bmi);
  const glucoses = patients.map((p) => p.glucose);
  const chols = patients.map((p) => p.cholesterol);
  const sysVals = patients.map((p) => p.sys).filter((x) => !Number.isNaN(x));
  const diaVals = patients.map((p) => p.dia).filter((x) => !Number.isNaN(x));

  const bmiBuckets = { Underweight: 0, Normal: 0, Overweight: 0, Obese: 0 };
  patients.forEach((p) => {
    if (bmiBuckets[p.bmiCat] !== undefined) bmiBuckets[p.bmiCat]++;
  });

  const glucSorted = [...glucoses].filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  const cholSorted = [...chols].filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);

  let highRisk = 0;
  patients.forEach((p) => {
    const bad =
      p.bmiCat === "Obese" ||
      p.glucoseF.label === "High" ||
      p.cholF.label === "High" ||
      p.bpF.label === "Stage 2+";
    if (bad) highRisk++;
  });

  return {
    count: patients.length,
    bmiMean: mean(bmis),
    glucoseMean: mean(glucoses),
    cholMean: mean(chols),
    sysMean: mean(sysVals),
    diaMean: mean(diaVals),
    bmiBuckets,
    highRisk,
    glucP50: percentile(glucSorted, 50),
    glucP90: percentile(glucSorted, 90),
    cholP50: percentile(cholSorted, 50),
    cholP90: percentile(cholSorted, 90),
  };
}

let chartBmi = null;
let chartGlucose = null;
let chartChol = null;
let chartScatter = null;
let allPatients = [];

function destroyCharts() {
  [chartBmi, chartGlucose, chartChol, chartScatter].forEach((c) => {
    if (c) c.destroy();
  });
  chartBmi = chartGlucose = chartChol = chartScatter = null;
}

function renderKpis(stats) {
  document.getElementById("kpi-count").textContent = stats.count.toLocaleString();
  document.getElementById("kpi-bmi").textContent = stats.bmiMean.toFixed(1);
  document.getElementById("kpi-glucose").textContent = Math.round(stats.glucoseMean);
  document.getElementById("kpi-chol").textContent = Math.round(stats.cholMean);
  document.getElementById("kpi-bp").textContent = `${Math.round(stats.sysMean)}/${Math.round(
    stats.diaMean
  )}`;
  document.getElementById("kpi-risk").textContent = stats.highRisk.toLocaleString();
  document.getElementById("kpi-risk-sub").textContent = `${((stats.highRisk / stats.count) * 100).toFixed(
    1
  )}% of cohort`;
}

function renderCharts(patients, stats) {
  destroyCharts();
  const common = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: { color: "#8b9cb0", font: { family: "DM Sans" } },
      },
    },
  };

  const gridColor = "rgba(46, 58, 74, 0.6)";
  const ticks = { color: "#8b9cb0", font: { family: "DM Sans", size: 11 } };

  chartBmi = new Chart(document.getElementById("chartBmi"), {
    type: "doughnut",
    data: {
      labels: Object.keys(stats.bmiBuckets),
      datasets: [
        {
          data: Object.values(stats.bmiBuckets),
          backgroundColor: ["#60a5fa", "#4ade80", "#fbbf24", "#f87171"],
          borderWidth: 0,
        },
      ],
    },
    options: {
      ...common,
      plugins: { ...common.plugins, legend: { position: "bottom", labels: { color: "#8b9cb0" } } },
    },
  });

  const gBins = [0, 80, 100, 126, 200, 400];
  const gLabels = ["<80", "80–99", "100–125", "126–199", "200+"];
  const gCounts = new Array(gLabels.length).fill(0);
  patients.forEach((p) => {
    if (Number.isNaN(p.glucose)) return;
    for (let i = 0; i < gBins.length - 1; i++) {
      if (p.glucose >= gBins[i] && p.glucose < gBins[i + 1]) {
        gCounts[i]++;
        break;
      }
    }
  });

  chartGlucose = new Chart(document.getElementById("chartGlucose"), {
    type: "bar",
    data: {
      labels: gLabels,
      datasets: [
        {
          label: "Patients",
          data: gCounts,
          backgroundColor: "#3d9fd9",
          borderRadius: 6,
        },
      ],
    },
    options: {
      ...common,
      scales: {
        x: { ticks, grid: { display: false } },
        y: { ticks, grid: { color: gridColor }, beginAtZero: true },
      },
    },
  });

  const cBins = [0, 150, 200, 240, 500];
  const cLabels = ["<150", "150–199", "200–239", "240+"];
  const cCounts = new Array(cLabels.length).fill(0);
  patients.forEach((p) => {
    if (Number.isNaN(p.cholesterol)) return;
    for (let i = 0; i < cBins.length - 1; i++) {
      if (p.cholesterol >= cBins[i] && p.cholesterol < cBins[i + 1]) {
        cCounts[i]++;
        break;
      }
    }
  });

  chartChol = new Chart(document.getElementById("chartChol"), {
    type: "bar",
    data: {
      labels: cLabels,
      datasets: [
        {
          label: "Patients",
          data: cCounts,
          backgroundColor: "#2dd4bf",
          borderRadius: 6,
        },
      ],
    },
    options: {
      ...common,
      scales: {
        x: { ticks, grid: { display: false } },
        y: { ticks, grid: { color: gridColor }, beginAtZero: true },
      },
    },
  });

  const sample = patients
    .filter((p) => !Number.isNaN(p.bmi) && !Number.isNaN(p.glucose))
    .filter((_, i) => i % 8 === 0)
    .slice(0, 800);
  chartScatter = new Chart(document.getElementById("chartScatter"), {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "BMI vs Glucose (sample)",
          data: sample.map((p) => ({ x: p.bmi, y: p.glucose })),
          pointRadius: 3,
          pointBackgroundColor: "rgba(61, 159, 217, 0.45)",
        },
      ],
    },
    options: {
      ...common,
      plugins: { ...common.plugins, legend: { display: false } },
      scales: {
        x: {
          title: { display: true, text: "BMI", color: "#8b9cb0" },
          ticks,
          grid: { color: gridColor },
        },
        y: {
          title: { display: true, text: "Glucose (mg/dL)", color: "#8b9cb0" },
          ticks,
          grid: { color: gridColor },
        },
      },
    },
  });
}

function renderInsights(stats) {
  const el = document.getElementById("insights");
  const pct = (n) => ((n / stats.count) * 100).toFixed(1);
  const obese = stats.bmiBuckets.Obese ?? 0;
  const highGlucose = allPatients.filter((p) => p.glucose >= 126).length;
  const highChol = allPatients.filter((p) => p.cholesterol >= 240).length;

  el.innerHTML = `
    <div class="insight">
      <h3>Cohort overview</h3>
      <p>${stats.count.toLocaleString()} patient records. Mean BMI ${stats.bmiMean.toFixed(1)}; median glucose ${Math.round(
    stats.glucP50
  )} mg/dL; median cholesterol ${Math.round(stats.cholP50)} mg/dL.</p>
    </div>
    <div class="insight warn">
      <h3>Weight distribution</h3>
      <p>${obese.toLocaleString()} patients (${pct(obese)}%) in the obese BMI range (≥30). Targeted screening and lifestyle programs may be relevant.</p>
    </div>
    <div class="insight risk">
      <h3>Metabolic markers</h3>
      <p>${highGlucose.toLocaleString()} (${pct(
    highGlucose
  )}%) with glucose ≥126 mg/dL; ${highChol.toLocaleString()} (${pct(
    highChol
  )}%) with total cholesterol ≥240 mg/dL. Values are for dashboard visualization only—not clinical advice.</p>
    </div>
  `;
}

let tableFilter = "";

function renderTable(patients) {
  const tbody = document.querySelector("#patientTable tbody");
  const q = tableFilter.trim().toLowerCase();
  const filtered = q
    ? patients.filter(
        (p) =>
          String(p.id).toLowerCase().includes(q) ||
          String(p.name).toLowerCase().includes(q)
      )
    : patients;

  const maxRows = 150;
  const slice = filtered.slice(0, maxRows);
  tbody.innerHTML = slice
    .map(
      (p) => `
    <tr>
      <td>${escapeHtml(p.id)}</td>
      <td>${escapeHtml(p.name)}</td>
      <td>${Number.isNaN(p.bmi) ? "—" : p.bmi.toFixed(1)}</td>
      <td><span class="badge ${badgeClassForBmi(p.bmiCat)}">${escapeHtml(p.bmiCat)}</span></td>
      <td>${escapeHtml(p.bp)}</td>
      <td><span class="badge ${p.bpF.cls}">${escapeHtml(p.bpF.label)}</span></td>
      <td>${Number.isNaN(p.glucose) ? "—" : p.glucose}</td>
      <td><span class="badge ${p.glucoseF.cls}">${escapeHtml(p.glucoseF.label)}</span></td>
      <td>${Number.isNaN(p.cholesterol) ? "—" : p.cholesterol}</td>
      <td><span class="badge ${p.cholF.cls}">${escapeHtml(p.cholF.label)}</span></td>
    </tr>
  `
    )
    .join("");

  document.getElementById("tableMeta").textContent =
    filtered.length > maxRows
      ? `Showing first ${maxRows} of ${filtered.length} matches. Refine search.`
      : `${slice.length} row(s)${q ? ` (filtered from ${patients.length})` : ""}.`;
}

function badgeClassForBmi(cat) {
  if (cat === "Normal") return "badge-ok";
  if (cat === "Underweight" || cat === "Overweight") return "badge-warn";
  if (cat === "Obese") return "badge-risk";
  return "";
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadData(text) {
  const raw = parseCSV(text);
  allPatients = raw.map(normalizeRow);
  const stats = computeStats(allPatients);
  renderKpis(stats);
  renderCharts(allPatients, stats);
  renderInsights(stats);
  renderTable(allPatients);
  document.getElementById("status").innerHTML = `Loaded <strong>${allPatients.length.toLocaleString()}</strong> records.`;
}

async function tryFetchDefault() {
  try {
    const res = await fetch("medical_reports_5000.csv", { cache: "no-store" });
    if (!res.ok) throw new Error("not ok");
    const text = await res.text();
    loadData(text);
    return true;
  } catch {
    document.getElementById("status").innerHTML =
      'No file loaded. Use <strong>Load CSV</strong> or serve this folder over HTTP (e.g. <code style="color:#3d9fd9">npx serve .</code>) to auto-load <strong>medical_reports_5000.csv</strong>.';
    return false;
  }
}

document.getElementById("fileInput").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => loadData(String(reader.result));
  reader.readAsText(file);
});

document.getElementById("searchInput").addEventListener("input", (e) => {
  tableFilter = e.target.value;
  renderTable(allPatients);
});

document.getElementById("btnReload").addEventListener("click", () => {
  tryFetchDefault();
});

tryFetchDefault();
