// Draws the connection lines of the homelab diagram, and on small screens lists each card's connections as text.
(function () {
  const diagram = document.querySelector('.diagram');
  if (!diagram) return;
  const NS = 'http://www.w3.org/2000/svg';
  const css = getComputedStyle(document.documentElement);
  const col = name => css.getPropertyValue(name).trim();

  // [from, to, colour, options]   opts: tag, sy/ey (start/end y offset), ext (dashed), elbow ('target' = bend near the target)
  const EDGES = [
    ['lan', 'router', '--line', { tag: 'LAN' }],
    ['router', 'home', '--line'],
    ['mac', 'ts', '--line', { tag: 'WireGuard' }],
    ['phone', 'ts', '--line'],
    ['ts', 'home', '--indigo-b', { ey: 12, tag: 'private' }],
    ['ts', 'navi', '--indigo-b'], ['ts', 'immich', '--indigo-b'], ['ts', 'port', '--indigo-b'],
    ['ts', 'pihole', '--indigo-b'], ['ts', 'fb', '--indigo-b'], ['ts', 'ssh', '--indigo-b'],
    ['visitor', 'funnel', '--green-b'], ['visitor', 'cf', '--green-b'],
    ['funnel', 'demo', '--indigo-b', { tag: 'HTTPS' }],
    ['cf', 'site', '--orange-b'],
    ['home', 'glances', '--line'], ['port', 'docker', '--line'],
    ['navi', 'music', '--line', { tag: 'reads (read-only)' }],
    ['immich', 'photos', '--line', { sy: -10, ey: -10 }],
    ['immich', 'pg', '--line', { sy: 10, elbow: 'target' }],
    ['pihole', 'dns', '--ext-b', { ext: true }],
    ['demo', 'dmusic', '--line', { tag: 'reads (read-only)' }],
    ['site', 'gh', '--ext-b', { ext: true, tag: 'deploys from' }],
    ['memlog', 'csv', '--line'], ['smartd', 'disk', '--line'],
  ];

  const node = id => diagram.querySelector(`[data-id="${id}"]`);
  const title = id => node(id).querySelector('b').textContent.trim();

  // Text version of the connections (shown on phones, where the lines are hidden).
  const outgoing = {};
  EDGES.forEach(([a, b]) => (outgoing[a] = outgoing[a] || []).push(title(b)));
  Object.entries(outgoing).forEach(([id, list]) => {
    const s = document.createElement('small');
    s.className = 'conn';
    s.textContent = list.join(', ');
    node(id).querySelector('.txt').appendChild(s);
  });

  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('wires');
  svg.setAttribute('aria-hidden', 'true');
  diagram.prepend(svg);

  function draw() {
    diagram.querySelectorAll('.tag').forEach(t => t.remove());
    [...svg.querySelectorAll('path.w')].forEach(p => p.remove());
    if (getComputedStyle(svg).display === 'none') return;
    const D = diagram.getBoundingClientRect();
    const box = id => { const r = node(id).getBoundingClientRect(); return { l: r.left - D.left, r: r.right - D.left, m: r.top - D.top + r.height / 2 }; };

    EDGES.forEach(([a, b, c, o = {}]) => {
      const A = box(a), B = box(b);
      const x1 = A.r, y1 = A.m + (o.sy || 0), x2 = B.l - 2, y2 = B.m + (o.ey || 0);
      const xm = o.elbow === 'target' ? x2 - 22 : (x1 + x2) / 2;
      const d = Math.abs(y1 - y2) < 1 ? `M${x1} ${y1} H${x2}` : `M${x1} ${y1} H${xm} V${y2} H${x2}`;
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d); p.setAttribute('class', 'w' + (o.ext ? ' ext' : ''));
      p.setAttribute('stroke', col(c));
      svg.appendChild(p);
      // arrowhead: every wire ends travelling right, into the left edge of its target card
      const h = document.createElementNS(NS, 'path');
      h.setAttribute('d', `M${x2 + 1} ${y2} l-9 -4.5 v9 z`); h.setAttribute('class', 'w head');
      h.style.fill = col(c); h.style.stroke = 'none';
      svg.appendChild(h);
      if (o.tag) {
        const t = document.createElement('span');
        t.className = 'tag'; t.textContent = o.tag;
        const straight = Math.abs(y1 - y2) < 1;
        t.style.left = (straight ? (x1 + x2) / 2 : xm) + 'px';
        t.style.top = (straight ? y1 - 14 : (y1 + y2) / 2) + 'px';
        diagram.appendChild(t);
      }
    });
  }

  draw();
  new ResizeObserver(draw).observe(diagram);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => location.reload());
})();
