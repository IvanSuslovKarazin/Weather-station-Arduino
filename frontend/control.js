(() => {
  const CONTROL_URL = '/api/device/control';
  const STATE_URL = '/api/device/commands';
  const TOKEN_KEY = 'token';

  let deviceState = { led: false, lcdText: '', interval: 15 };

  function addControlPanel(slot) {
    const style = document.createElement('style');
    style.textContent = `
      .control-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 12px; }
      .control-row > :first-child { min-width: 170px; }
      .control-panel input[type=text], .control-panel select, .control-panel button {
        padding: 6px 10px; border: 1px solid rgba(128, 128, 128, 0.6); border-radius: 8px;
        background: transparent; color: inherit; font: inherit; }
      .control-status { min-height: 1.4em; margin: 0; }
      .control-status.ok { color: #2e9e57; }
      .control-status.error { color: #d64545; }
    `;
    document.head.appendChild(style);

    slot.innerHTML = `
      <div class="control-panel">
        <div class="control-row">
          <span>Світлодіод</span>
          <label><input type="checkbox" id="led-input"> <span id="led-text">Вимк.</span></label>
        </div>
        <form class="control-row" id="lcd-form">
          <label for="lcd-input">Текст на екрані LCD</label>
          <input type="text" id="lcd-input" maxlength="16" placeholder="до 16 символів">
          <span id="lcd-counter">0/16</span>
          <button type="submit">Надіслати</button>
        </form>
        <div class="control-row">
          <label for="interval-select">Інтервал опитування</label>
          <select id="interval-select">
            <option value="5">5 с</option>
            <option value="15">15 с</option>
            <option value="60">60 с</option>
          </select>
        </div>
        <p class="control-status" id="control-status"></p>
      </div>
    `;

    const ledInput = document.getElementById('led-input');
    const ledText = document.getElementById('led-text');
    const lcdForm = document.getElementById('lcd-form');
    const lcdInput = document.getElementById('lcd-input');
    const lcdCounter = document.getElementById('lcd-counter');
    const intervalSelect = document.getElementById('interval-select');
    const status = document.getElementById('control-status');

    function showState() {
      ledInput.checked = deviceState.led;
      ledText.textContent = deviceState.led ? 'Увімк.' : 'Вимк.';
      lcdInput.value = deviceState.lcdText;
      lcdCounter.textContent = lcdInput.value.length + '/16';
      intervalSelect.value = String(deviceState.interval);
    }

    function showStatus(text, type) {
      status.textContent = text;
      status.className = 'control-status ' + (type || '');
    }

    async function loadState() {
      try {
        const response = await fetch(STATE_URL);
        if (response.ok) {
          deviceState = Object.assign(deviceState, await response.json());
          showState();
        }
      } catch (error) {}
    }

    async function sendCommand(changes) {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) {
        showStatus('Увійдіть в акаунт, щоб керувати пристроєм.', 'error');
        showState();
        return;
      }

      showStatus('Надсилаю...');

      try {
        const response = await fetch(CONTROL_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + token,
          },
          body: JSON.stringify(changes),
        });

        if (response.status === 401 || response.status === 403) {
          showStatus('Сесія закінчилась, увійдіть знову.', 'error');
        } else if (!response.ok) {
          showStatus('Помилка сервера: ' + response.status, 'error');
        } else {
          deviceState = Object.assign(deviceState, await response.json());
          showStatus('Команду надіслано', 'ok');
        }
      } catch (error) {
        showStatus('Немає зв\'язку із сервером.', 'error');
      }

      showState();
    }

    ledInput.addEventListener('change', () => sendCommand({ led: ledInput.checked }));

    intervalSelect.addEventListener('change', () => sendCommand({ interval: Number(intervalSelect.value) }));

    lcdInput.addEventListener('input', () => {
      lcdCounter.textContent = lcdInput.value.length + '/16';
    });

    lcdForm.addEventListener('submit', (event) => {
      event.preventDefault();
      sendCommand({ lcdText: lcdInput.value });
    });

    showState();
    loadState();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const slot = document.getElementById('control-panel-slot');
    if (slot) addControlPanel(slot);
  });
})();
