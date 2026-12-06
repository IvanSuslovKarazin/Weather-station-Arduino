(() => {
  const HISTORY_URL = '/api/weather/history';
  const CHART_JS_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js';
  const MAX_POINTS = 400;

  const ranges = [
    { key: '1h', label: '1 година', ms: 60 * 60 * 1000, gap: 2 * 60 * 1000 },
    { key: '24h', label: '24 години', ms: 24 * 60 * 60 * 1000, gap: 10 * 60 * 1000 },
    { key: '7d', label: '7 днів', ms: 7 * 24 * 60 * 60 * 1000, gap: 60 * 60 * 1000 },
  ];

  let weatherChart = null;
  let currentRange = ranges[0];
  let chartMessage = null;

  function getPoints(json) {
    const list = Array.isArray(json) ? json : json.data || [];
    const points = [];

    for (const item of list) {
      const time = new Date(item.createdAt).getTime();
      if (!isNaN(time)) {
        points.push({ time: time, temperature: item.temperature, humidity: item.humidity });
      }
    }

    points.sort((a, b) => a.time - b.time);

    const step = Math.ceil(points.length / MAX_POINTS);
    return points.filter((point, index) => index % step === 0);
  }

  function makeLine(points, field, gap) {
    const line = [];

    for (let i = 0; i < points.length; i++) {
      if (typeof points[i][field] !== 'number') continue;

      if (i > 0 && points[i].time - points[i - 1].time > gap) {
        line.push({ x: points[i - 1].time + 1, y: null });
      }
      line.push({ x: points[i].time, y: points[i][field] });
    }

    return line;
  }

  function two(n) {
    return String(n).padStart(2, '0');
  }

  function formatTime(ms) {
    const d = new Date(ms);
    const time = two(d.getHours()) + ':' + two(d.getMinutes());
    if (currentRange.key === '7d') {
      return two(d.getDate()) + '.' + two(d.getMonth() + 1) + ' ' + time;
    }
    return time;
  }

  function createChart(canvas) {
    const textColor = getComputedStyle(canvas).color;
    const gridColor = 'rgba(128, 128, 128, 0.2)';

    weatherChart = new Chart(canvas, {
      type: 'line',
      data: {
        datasets: [
          {
            label: 'Температура, °C',
            data: [],
            yAxisID: 'yTemp',
            borderColor: '#e4572e',
            backgroundColor: '#e4572e',
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.25,
          },
          {
            label: 'Вологість, %',
            data: [],
            yAxisID: 'yHum',
            borderColor: '#2e86de',
            backgroundColor: '#2e86de',
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.25,
          },
        ],
      },
      options: {
        parsing: false,
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        scales: {
          x: {
            type: 'linear',
            ticks: { color: textColor, maxTicksLimit: 8, callback: formatTime },
            grid: { color: gridColor },
          },
          yTemp: {
            position: 'left',
            title: { display: true, text: '°C', color: textColor },
            ticks: { color: textColor },
            grid: { color: gridColor },
          },
          yHum: {
            position: 'right',
            min: 0,
            max: 100,
            title: { display: true, text: '%', color: textColor },
            ticks: { color: textColor },
            grid: { drawOnChartArea: false },
          },
        },
        plugins: {
          legend: { position: 'bottom', labels: { color: textColor } },
          tooltip: {
            callbacks: {
              title: (items) => new Date(items[0].parsed.x).toLocaleString('uk-UA'),
            },
          },
        },
      },
    });
  }

  async function loadHistory() {
    const range = currentRange;

    try {
      const response = await fetch(HISTORY_URL + '?period=' + range.key);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const json = await response.json();

      if (range !== currentRange) return;

      const points = getPoints(json);
      const now = Date.now();

      weatherChart.data.datasets[0].data = makeLine(points, 'temperature', range.gap);
      weatherChart.data.datasets[1].data = makeLine(points, 'humidity', range.gap);
      weatherChart.options.scales.x.min = now - range.ms;
      weatherChart.options.scales.x.max = now;
      weatherChart.update();

      chartMessage.textContent = points.length ? '' : 'Немає даних за цей період';
    } catch (error) {
      chartMessage.textContent = 'Не вдалося завантажити дані: ' + error.message;
    }
  }

  function addRangeButtons(canvas) {
    const style = document.createElement('style');
    style.textContent = `
      .range-buttons { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
      .range-buttons button { padding: 6px 14px; border: 1px solid currentColor; border-radius: 8px;
        background: transparent; color: inherit; font: inherit; cursor: pointer; opacity: 0.6; }
      .range-buttons button.active { opacity: 1; font-weight: 600; background: rgba(128, 128, 128, 0.25); }
      .chart-message { min-height: 1.4em; margin: 0 0 8px; opacity: 0.8; }
    `;
    document.head.appendChild(style);

    const box = document.createElement('div');
    box.className = 'range-buttons';

    for (const range of ranges) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = range.label;
      if (range === currentRange) button.classList.add('active');

      button.addEventListener('click', () => {
        currentRange = range;
        box.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
        button.classList.add('active');
        loadHistory();
      });

      box.appendChild(button);
    }

    chartMessage = document.createElement('p');
    chartMessage.className = 'chart-message';

    canvas.before(box, chartMessage);
  }

  function loadChartJs() {
    return new Promise((resolve, reject) => {
      if (window.Chart) return resolve();
      const script = document.createElement('script');
      script.src = CHART_JS_URL;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Chart.js не завантажився'));
      document.head.appendChild(script);
    });
  }

  async function startCharts() {
    const canvas = document.getElementById('sensorChart') || document.getElementById('weatherChart');
    if (!canvas) return;

    addRangeButtons(canvas);

    try {
      await loadChartJs();
    } catch (error) {
      chartMessage.textContent = error.message;
      return;
    }

    createChart(canvas);
    loadHistory();
    setInterval(loadHistory, 30000);
  }

  document.addEventListener('DOMContentLoaded', startCharts);
})();
