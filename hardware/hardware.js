const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const axios = require('axios');

const SERIAL_PATH = process.env.SERIAL_PORT || 'COM5'; //  порт з Arduino IDE
const API_URL = process.env.API_URL || 'https://weather-station-arduino.onrender.com'; //- базова адреса бекенд-сервера

const port = new SerialPort({
  path: SERIAL_PATH,
  baudRate: 9600,
});

const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));

let lastCommands = {
  led: null,
  lcdText: null,
  interval: null,
};

port.on('open', () => {
  console.log(`[Serial] Порт ${SERIAL_PATH} відкрит. Чекаю данні .... `);
});

port.on('error', (err) => {
  console.error('[Serial] Помилка порту:', err.message);
});

parser.on('data', async(rawLine) => {          // - оскільки всередині використовуємо await axios.post;
  const line = rawLine.trim();
  if (!line) return;

  let sensorData;
  try {
    sensorData = JSON.parse(line);
  } catch (err) {
    console.warn('[Parser] Пропущено збитий кадр:', line);
    return;
  }

  const isValid =
    typeof sensorData.temperature === 'number' &&
    typeof sensorData.humidity === 'number' &&
    typeof sensorData.light === 'number';

  if (!isValid) {
    console.warn('[Parser] Невірний тип данних:', sensorData);
    return;
  }

  console.log('[Arduino -> Node.js]', sensorData);

  try {
    const response = await axios.post(`${API_URL}/api/weather`, sensorData, {
      timeout: 5000,
    });
    console.log(`[API -> Server] Збережено (HTTP ${response.status}):`, response.data);
  } catch (err) {
    console.error('[API] Не вдалося відправити дані:', err.message);
  }
});

async function syncDeviceCommands() {
  if (!port.isOpen) return;

  try {
    const response = await axios.post(
      `${API_URL}/api/device/commands`,
      {
        currentState: lastCommands,
      },
      {
        timeout: 5000,
      }
    );

    //{ led, lcdText, interval } або { commands: { ... } }
    const cmd = response.data && response.data.commands ? response.data.commands : response.data;
    if (!cmd || typeof cmd !== 'object') return;

    if (typeof cmd.led === 'boolean' && cmd.led !== lastCommands.led) {
      port.write(`LED:${cmd.led ? 1 : 0}\n`);
      lastCommands.led = cmd.led;
      console.log(`[Command -> Arduino] LED: ${cmd.led}`);
    }

    if (typeof cmd.lcdText === 'string' && cmd.lcdText !== lastCommands.lcdText) {
      const safeText = cmd.lcdText.replace(/[\r\n]+/g, ' ').slice(0, 16);
      port.write(`LCD:${safeText}\n`);
      lastCommands.lcdText = cmd.lcdText;
      console.log(`[Command -> Arduino] LCD: "${safeText}"`);
    }

    if (typeof cmd.interval === 'number' && !Number.isNaN(cmd.interval) && cmd.interval !== lastCommands.interval) {
      const seconds = Math.round(cmd.interval);
      port.write(`INT:${seconds}\n`);
      lastCommands.interval = cmd.interval;
      console.log(`[Command -> Arduino] Interval: ${seconds}s`);
    }
  } catch (err) {
    console.error('[API] Помилка синхронізації команд (POST):', err.message);
  }
}

setInterval(syncDeviceCommands, 5000);
