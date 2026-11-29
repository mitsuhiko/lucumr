// Google Trends interest of words LLMs overuse, one word at a time, with how
// far each diverged from wordfreq in coding-agent output.  Made for
// /2026/5/4/content-for-contents-sake/; the data (config.data) is
// word-trends.json in that post's folder:
//
//   sourceRange, baselineRange, recentRange: ["YYYY-MM", "YYYY-MM"]
//   words: [{word, baseline, recent, multiplier, increasePct,
//            annual: [[year, value]], recentSeries: [["YYYY-MM", value]],
//            coding: {ratio}}]
//
// config.intro: the text next to the word picker.
//
// The chart has two parts: the years before 2024 compressed to annual means,
// the time since stretched out.  It is drawn at the width it gets.

const formatMean = (v) => v.toFixed(1);
const formatPct = (v) => `${v >= 0 ? "+" : ""}${Math.round(v)}%`;
const formatRatio = (v) => `${v.toFixed(1)}×`;

function monthToDecimal(ym) {
  const [year, month] = ym.split("-").map(Number);
  return year + (month - 1) / 12;
}
function formatMonth(ym) {
  const [year, month] = ym.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1))
    .toLocaleString("en", { month: "short", year: "numeric", timeZone: "UTC" });
}

function chart(ctx, data, word, width) {
  const { svg } = ctx;
  const narrow = width < 520;
  const height = narrow ? 250 : 320;
  const left = 34, right = 10, top = 28, bottom = 30, gap = 24;
  const plotBottom = height - bottom;
  const plotWidth = width - left - right;
  const historyStart = left;
  const historyEnd = historyStart + Math.round((plotWidth - gap) * 0.42);
  const recentStart = historyEnd + gap;
  const recentEnd = width - right;
  const firstYear = Number(data.baselineRange[0].slice(0, 4));
  const years = Number(data.baselineRange[1].slice(0, 4)) + 1 - firstYear;
  const latest = monthToDecimal(data.sourceRange[1]);

  const xHistory = (t) => historyStart + ((t - firstYear) / years) * (historyEnd - historyStart);
  const xRecent = (t) => recentStart + ((t - 2024) / Math.max(0.01, latest - 2024)) * (recentEnd - recentStart);
  const y = (v) => plotBottom - (Math.max(0, Math.min(100, v)) / 100) * (plotBottom - top);
  const path = (points, x) => points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
  const line = (x1, y1, x2, y2, cls) => svg("line", { x1, y1, x2, y2, class: cls });
  const text = (x, yy, s, props = {}) => svg("text", { x, y: yy, ...props }, s);

  const history = word.annual.map(([year, v]) => ({ t: year + 0.5, v }));
  const recent = word.recentSeries.map(([ym, v]) => ({ t: monthToDecimal(ym), v }));
  const titleId = ctx.id("trend-title");
  const descId = ctx.id("trend-desc");

  const root = svg("svg", {
    class: "widget-svg trends-svg", width, height, viewBox: `0 0 ${width} ${height}`,
    role: "img", "aria-labelledby": `${titleId} ${descId}`,
  },
  svg("title", { id: titleId }, `${word.word}: Google Trends interest`),
  svg("desc", { id: descId }, `Averaged Google Trends interest in “${word.word}”. 2004 to 2023 as annual means; since 2024 as a three month moving average.`),
  svg("rect", { x: historyStart, y: top, width: historyEnd - historyStart, height: plotBottom - top, class: "trends-bg-history" }),
  svg("rect", { x: recentStart, y: top, width: recentEnd - recentStart, height: plotBottom - top, class: "trends-bg-recent" }));

  for (const tick of [0, 25, 50, 75, 100]) {
    root.append(line(historyStart, y(tick), historyEnd, y(tick), "grid"),
      line(recentStart, y(tick), recentEnd, y(tick), "grid"),
      text(left - 7, y(tick) + 4, String(tick), { "text-anchor": "end" }));
  }
  root.append(line(historyStart, plotBottom, historyEnd, plotBottom, "axis"),
    line(recentStart, plotBottom, recentEnd, plotBottom, "axis"));

  const meanY = y(word.baseline);
  const recentMeanY = y(word.recent);
  root.append(line(historyStart, meanY, historyEnd, meanY, "trends-mean"),
    line(recentStart, meanY, recentEnd, meanY, "trends-mean"),
    line(recentStart, recentMeanY, recentEnd, recentMeanY, "trends-recent-mean"));

  root.append(svg("path", { d: path(history, xHistory), class: "trends-line" }),
    svg("path", { d: path(recent, xRecent), class: "trends-line" }));
  if (history.length && recent.length) {
    const a = history[history.length - 1], b = recent[0];
    root.append(svg("path", {
      d: `M${xHistory(a.t).toFixed(1)} ${y(a.v).toFixed(1)}L${xRecent(b.t).toFixed(1)} ${y(b.v).toFixed(1)}`,
      class: "trends-line trends-connector",
    }));
  }
  for (const [year, v] of word.annual.filter(([year]) => year % 5 === 0)) {
    root.append(svg("circle", { cx: xHistory(year + 0.5), cy: y(v), r: 3, class: "trends-dot", opacity: 0.7 }));
  }
  if (recent.length) {
    const last = recent[recent.length - 1];
    root.append(svg("circle", { cx: xRecent(last.t), cy: y(last.v), r: 4.5, class: "trends-dot" }));
  }

  // the break between the two scales
  const bx = historyEnd + gap / 2;
  root.append(svg("path", { d: `M${bx - 7} ${plotBottom - 6}l6 12M${bx + 1} ${plotBottom - 6}l6 12`, class: "trends-break" }));

  const axisY = plotBottom + 19;
  const lastYear = firstYear + years - 1, midYear = Math.round((firstYear + lastYear) / 2);
  root.append(text(historyStart, axisY, String(firstYear)),
    text(xHistory(midYear + 0.5), axisY, String(midYear), { "text-anchor": "middle" }),
    text(historyEnd, axisY, String(lastYear), { "text-anchor": "end" }),
    text(recentStart, axisY, "2024", { class: "is-strong" }),
    text(recentEnd, axisY, formatMonth(data.sourceRange[1]), { "text-anchor": "end" }));

  root.append(text(historyStart, top - 9, narrow ? "2004–2023" : "2004–2023, annual means", { class: "is-strong" }),
    text(recentStart, top - 9, narrow ? "2024–now" : "2024–now, 3-month average", { class: "is-strong" }));
  // the means, labelled over the lines (above the one, below the other, so they part)
  const above = meanY > recentMeanY;
  root.append(text(recentEnd - 4, meanY + (above ? 15 : -7), `historic mean ${formatMean(word.baseline)}`, { "text-anchor": "end", class: "trends-label trends-label-mean" }),
    text(recentEnd - 4, recentMeanY + (above ? -7 : 15), `recent mean ${formatMean(word.recent)}`, { "text-anchor": "end", class: "trends-label trends-label-recent" }));
  return root;
}

export function mount(body, config, ctx) {
  const { h } = ctx;
  const data = config.data;
  const selectId = ctx.id("trends-word");

  const select = h("select", { class: "widget-select", id: selectId },
    data.words.map((w) => h("option", { value: w.word },
      `${w.word} (${formatPct(w.increasePct)}, ${formatRatio(w.coding.ratio)} coding)`)));
  const stat = (label, accent) => {
    const value = h("span", accent ? "widget-stat-value is-accent" : "widget-stat-value", "—");
    return { node: h("div", "widget-stat widget-panel", h("span", "widget-label", label), value), value };
  };
  const stats = [
    stat("2004–2023 mean"),
    stat("2024–now mean"),
    stat("trends increase", true),
    stat("coding / wordfreq", true),
  ];
  const plot = h("div", "widget-panel trends-plot");

  body.append(
    h("div", "trends-head",
      h("div", null, h("label", { class: "widget-label", for: selectId }, "Word"), select),
      config.intro ? h("p", "trends-intro widget-muted", config.intro) : null),
    h("div", { class: "widget-stats", "aria-live": "polite" }, stats.map((s) => s.node)),
    plot);

  let width = 0;
  function render() {
    const word = data.words.find((w) => w.word === select.value) || data.words[0];
    stats[0].value.textContent = formatMean(word.baseline);
    stats[1].value.textContent = formatMean(word.recent);
    stats[2].value.textContent = formatRatio(word.multiplier);
    stats[3].value.textContent = formatRatio(word.coding.ratio);
    if (width) plot.replaceChildren(chart(ctx, data, word, width));
  }
  ctx.listen(select, "change", render);
  ctx.onResize((w) => { width = w - 2; render(); }, plot);
}
