// venkateshprabu.me home page: flip card, LED clocks, scroll reveal

// Flip the hero card between the avatar and the neofetch terminal
const flip = document.querySelector('.flip');
if (flip) {
  flip.addEventListener('click', () => {
    const on = flip.getAttribute('aria-pressed') === 'true';
    flip.setAttribute('aria-pressed', String(!on));
  });
}

// LED clocks (IST + New York)
function renderLedCells(containerId, timeStr) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = timeStr.split('').map(char => {
    if (char === ':') return '<span class="led-colon">:</span>';
    return `<span class="led-cell"><span class="led-ghost" aria-hidden="true">8</span><span class="led-val">${char}</span></span>`;
  }).join('');
}

function updateClocks() {
  const now = new Date();

  // IST (Asia/Kolkata, fixed UTC+05:30)
  const istTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).format(now);

  // New York (America/New_York, follows EST/EDT)
  const nycParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', second: '2-digit',
    timeZoneName: 'shortOffset', hour12: false
  }).formatToParts(now);

  const nycTime = nycParts
    .filter(p => ['hour', 'minute', 'second', 'literal'].includes(p.type) && p.value !== ' ')
    .map(p => p.value)
    .join('');

  // "GMT-5" -> "(UTC-05:00)"
  const rawOffset = nycParts.find(p => p.type === 'timeZoneName')?.value || 'GMT-5';
  const match = rawOffset.match(/GMT([+-])(\d+)/);
  const offset = match ? `(UTC${match[1]}${match[2].padStart(2, '0')}:00)` : '(UTC-05:00)';

  renderLedCells('clock-ist', istTime);
  renderLedCells('clock-nyc', nycTime);
  const off = document.getElementById('nyc-offset');
  if (off) off.textContent = offset;
}

updateClocks();
setInterval(updateClocks, 1000);

// Fade sections in as they scroll into view
const reveals = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  reveals.forEach(el => io.observe(el));
} else {
  reveals.forEach(el => el.classList.add('in'));
}
