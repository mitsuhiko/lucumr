// A sankey diagram: columns of nodes, links between them.
//
//   ```widget sankey
//   data: chart.yaml        # or the keys below right here
//   title: What it shows    # shown above, and the diagram's accessible name
//   caption: What it counts
//   ```
//
// The data (config.data, or the config itself):
//
//   unit: crates                     # for the tooltips: "a → b: 12 crates"
//   columns:                         # left to right, each top to bottom
//     - [{id: all, label: Everything, sub: a second line, color: navy}]
//     - [{id: a, label: Some}, {id: b, label: Others}]
//   links:                           # source, target, value, colour (else the source's)
//     - [all, a, 12]
//     - [all, b, 30, grey]
//
// Colours are names of the chart palette (widgets.css): blue, red, navy,
// orange, purple, yellow, green, grey.  Layout, all optional, in pixels:
// plot_height (340), label_left (190), label_right (220), node_pad (18),
// font_size (13), min_width (640, below that it scrolls), align (center|top).
//
// It is drawn at the width it gets, so text stays at its size on any screen.

const NODE_WIDTH = 12;
const TOP = 8;

function fmt(n) {
  return n.toLocaleString("en-US");
}

const colorOf = (name) => `var(--chart-${name || "grey"})`;

function layout(chart, width) {
  const plot = chart.plot_height || 340;
  const left = chart.label_left ?? 190;
  const right = chart.label_right ?? 220;
  const pad = chart.node_pad || 18;
  const fontSize = chart.font_size || 13;
  const lineHeight = fontSize + 3;

  const nodes = {};
  chart.columns.forEach((column, ci) => {
    column.forEach((node, ri) => {
      nodes[node.id] = { ...node, col: ci, row: ri, inSum: 0, outSum: 0, ins: [], outs: [] };
    });
  });
  const links = chart.links.map(([source, target, value, color]) => {
    if (!nodes[source] || !nodes[target]) throw new Error(`sankey: unknown node in link ${source} → ${target}`);
    const link = { source: nodes[source], target: nodes[target], value, color };
    link.source.outSum += value;
    link.target.inSum += value;
    link.source.outs.push(link);
    link.target.ins.push(link);
    return link;
  });
  for (const id in nodes) nodes[id].value = Math.max(nodes[id].inSum, nodes[id].outSum);

  // one scale for all columns, so widths compare
  let scale = Infinity;
  for (const column of chart.columns) {
    const total = column.reduce((sum, n) => sum + nodes[n.id].value, 0);
    scale = Math.min(scale, (plot - pad * (column.length - 1)) / total);
  }

  const ncol = chart.columns.length;
  const span = width - left - right - NODE_WIDTH;
  chart.columns.forEach((column, ci) => {
    const heights = column.map((n) => Math.max(2, nodes[n.id].value * scale));
    const used = heights.reduce((a, b) => a + b, 0) + pad * (column.length - 1);
    let y = TOP + (chart.align === "top" ? 0 : (plot - used) / 2);
    column.forEach((n, ri) => {
      const node = nodes[n.id];
      node.x = left + (ncol > 1 ? (span * ci) / (ncol - 1) : 0);
      node.y = y;
      node.h = heights[ri];
      y += heights[ri] + pad;
    });
  });

  // link ends stack on their nodes in the order of the nodes they connect to
  for (const id in nodes) {
    const node = nodes[id];
    let y = node.y;
    node.outs.sort((a, b) => a.target.row - b.target.row);
    for (const link of node.outs) {
      link.sy = y;
      link.w = link.value * scale;
      y += link.w;
    }
    y = node.y;
    node.ins.sort((a, b) => a.source.row - b.source.row);
    for (const link of node.ins) {
      link.ty = y;
      y += link.value * scale;
    }
  }

  // labels centred on their node, pushed apart where small nodes crowd
  let bottom = TOP + plot;
  let top = 0;
  for (const column of chart.columns) {
    let prev = -Infinity;
    for (const n of column) {
      const node = nodes[n.id];
      const extent = (node.sub ? 2 : 1) * lineHeight;
      let labelTop = node.y + node.h / 2 - extent / 2;
      if (labelTop < prev + 4) labelTop = prev + 4;
      node.labelTop = labelTop;
      prev = labelTop + extent;
      bottom = Math.max(bottom, prev);
      top = Math.min(top, labelTop - TOP);
    }
  }
  return { nodes, links, top: Math.floor(top), height: Math.ceil(bottom + TOP - top), fontSize, lineHeight };
}

function ribbon(link) {
  const x0 = link.source.x + NODE_WIDTH;
  const x1 = link.target.x;
  const xm = (x0 + x1) / 2;
  const w = Math.max(link.w, 0.8);
  const a = link.sy;
  const b = link.ty;
  return `M${x0},${a}C${xm},${a} ${xm},${b} ${x1},${b}` +
    `L${x1},${b + w}C${xm},${b + w} ${xm},${a + w} ${x0},${a + w}Z`;
}

function draw(ctx, chart, title, width) {
  const { svg } = ctx;
  const { nodes, links, top, height, fontSize, lineHeight } = layout(chart, width);
  const titleId = ctx.id("sankey-title");
  const root = svg("svg", {
    class: "widget-svg sankey-svg",
    width,
    height,
    viewBox: `0 ${top} ${width} ${height}`,
    role: "img",
    "aria-labelledby": title ? titleId : null,
    style: `--sankey-font: ${fontSize}px`,
  });
  if (title) root.append(svg("title", { id: titleId }, title));

  const linkLayer = svg("g", { class: "sankey-links" });
  for (const link of links) {
    linkLayer.append(svg("path", { d: ribbon(link), style: `fill: ${colorOf(link.color || link.source.color)}` },
      svg("title", null, `${link.source.label} → ${link.target.label}: ${fmt(link.value)} ${chart.unit || ""}`.trim())));
  }
  root.append(linkLayer);

  const ncol = chart.columns.length;
  const nodeLayer = svg("g", { class: "sankey-nodes" });
  for (const key in nodes) {
    const node = nodes[key];
    nodeLayer.append(svg("rect", {
      x: node.x, y: node.y, width: NODE_WIDTH, height: node.h, rx: 2,
      style: `fill: ${colorOf(node.color)}`,
    }));
    const first = node.col === 0 && ncol > 1;
    const tx = first ? node.x - 8 : node.x + NODE_WIDTH + 8;
    const text = svg("text", {
      class: "halo",
      x: tx,
      y: node.labelTop + lineHeight / 2,
      "text-anchor": first ? "end" : "start",
      "dominant-baseline": "middle",
    },
    svg("tspan", { class: "sankey-value" }, fmt(node.value)),
    svg("tspan", null, ` ${node.label}`));
    if (node.sub) text.append(svg("tspan", { class: "sankey-sub", x: tx, dy: lineHeight }, node.sub));
    nodeLayer.append(text);
  }
  root.append(nodeLayer);
  return root;
}

export function mount(body, config, ctx) {
  const chart = config.data || config;
  const minWidth = chart.min_width || 640;
  const scroller = ctx.h("div", "widget-scroll");
  body.append(scroller);
  ctx.onResize((width) => {
    scroller.replaceChildren(draw(ctx, chart, config.title, Math.max(width, minWidth)));
  });
}
