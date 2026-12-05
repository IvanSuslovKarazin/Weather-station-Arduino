// Базовий URL бекенду (коли бекенд буде готовий, підстав сюди його адресу, наприклад 'https://ваш-сервер.onrender.com')
const API_BASE_URL = '';

// Елементи інтерфейсу
const stationStatusEl = document.getElementById('station-status');
const tempValEl = document.getElementById('temp-val');
const humValEl = document.getElementById('hum-val');
const lightValEl = document.getElementById('light-val');
const lastUpdatedEl = document.getElementById('last-updated');
const extTempEl = document.getElementById('ext-temp');
const extDescEl = document.getElementById('ext-desc');

// Елементи авторизації та захисту панелі
const authOnlySection = document.getElementById('auth-only-section');
const authModal = document.getElementById('auth-modal');
const openAuthBtn = document.getElementById('open-auth-btn');
const closeAuthBtn = document.getElementById('close-auth-btn');
const logoutBtn = document.getElementById('logout-btn');
const userGreeting = document.getElementById('user-greeting');

const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const loginError = document.getElementById('login-error');
const registerError = document.getElementById('register-error');

// ==========================================
// 1. АВТОРИЗАЦІЯ ТА ЗАХИСТ ПАНЕЛІ (JWT)
// ==========================================

function updateAuthUI() {
  const token = localStorage.getItem('jwt_token');
  const username = localStorage.getItem('username');

  if (token) {
    // Користувач увійшов: показуємо панель керування Arduino та кнопку "Вийти"
    authOnlySection.classList.remove('hidden');
    openAuthBtn.classList.add('hidden');
    logoutBtn.classList.remove('hidden');
    if (username) {
      userGreeting.textContent = `Привіт, ${username}!`;
      userGreeting.classList.remove('hidden');
    }
  } else {
    // Гість: приховуємо панель керування
    authOnlySection.classList.add('hidden');
    openAuthBtn.classList.remove('hidden');
    logoutBtn.classList.add('hidden');
    userGreeting.classList.add('hidden');
  }
}

// Відкриття / закриття модального вікна
openAuthBtn.addEventListener('click', () => authModal.classList.remove('hidden'));
closeAuthBtn.addEventListener('click', () => authModal.classList.add('hidden'));

// Перемикання вкладок Вхід / Реєстрація
tabLogin.addEventListener('click', () => {
  tabLogin.classList.add('active');
  tabRegister.classList.remove('active');
  loginForm.classList.remove('hidden');
  registerForm.classList.add('hidden');
});

tabRegister.addEventListener('click', () => {
  tabRegister.classList.add('active');
  tabLogin.classList.remove('active');
  registerForm.classList.remove('hidden');
  loginForm.classList.add('hidden');
});

// Обробка форми входу
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.classList.add('hidden');

  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Помилка входу');

    localStorage.setItem('jwt_token', data.token);
    if (data.username) localStorage.setItem('username', data.username);

    authModal.classList.add('hidden');
    loginForm.reset();
    updateAuthUI();
  } catch (err) {
    loginError.textContent = err.message;
    loginError.classList.remove('hidden');
  }
});

// Обробка форми реєстрації
registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  registerError.classList.add('hidden');

  const username = document.getElementById('reg-username').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Помилка реєстрації');

    // Якщо бекенд одразу повертає токен після реєстрації — авторизуємо користувача
    if (data.token) {
      localStorage.setItem('jwt_token', data.token);
      localStorage.setItem('username', username);
      authModal.classList.add('hidden');
      updateAuthUI();
    } else {
      // Інакше перемикаємо на вкладку входу
      tabLogin.click();
    }
    registerForm.reset();
  } catch (err) {
    registerError.textContent = err.message;
    registerError.classList.remove('hidden');
  }
});

// Вихід з акаунта
logoutBtn.addEventListener('click', () => {
  localStorage.removeItem('jwt_token');
  localStorage.removeItem('username');
  updateAuthUI();
});

// ==========================================
// 2. REAL-TIME ОНОВЛЕННЯ ДАНИХ (КОЖНІ 10 СЕК)
// ==========================================

function setStationStatus(isOnline) {
  if (isOnline) {
    stationStatusEl.textContent = 'Онлайн';
    stationStatusEl.classList.remove('offline');
    stationStatusEl.classList.add('online');
  } else {
    stationStatusEl.textContent = 'Офлайн';
    stationStatusEl.classList.remove('online');
    stationStatusEl.classList.add('offline');
  }
}

async function fetchWeatherData() {
  // 1. Отримуємо показники з Arduino
  try {
    const res = await fetch(`${API_BASE_URL}/api/weather/current`);
    if (!res.ok) throw new Error('Помилка отримання даних станції');

    const data = await res.json();
    tempValEl.textContent = data.temperature ?? '--';
    humValEl.textContent = data.humidity ?? '--';
    lightValEl.textContent = data.light ?? '--';

    // Перевіряємо свіжість даних (якщо немає понад 1 хвилину = 60 000 мс -> Офлайн)
    const updatedTime = data.updatedAt || data.timestamp || data.createdAt;
    if (updatedTime) {
      const lastDate = new Date(updatedTime);
      lastUpdatedEl.textContent = lastDate.toLocaleTimeString('uk-UA');
      const isFresh = (Date.now() - lastDate.getTime()) <= 60000;
      setStationStatus(isFresh);
    } else {
      lastUpdatedEl.textContent = new Date().toLocaleTimeString('uk-UA');
      setStationStatus(true);
    }
  } catch (err) {
    setStationStatus(false);
  }

  // 2. Отримуємо погоду на вулиці
  try {
    const extRes = await fetch(`${API_BASE_URL}/api/weather/external`);
    if (!extRes.ok) throw new Error('Помилка зовнішньої погоди');

    const extData = await extRes.json();
    extTempEl.textContent = extData.temperature ?? extData.temp ?? '--';
    extDescEl.textContent = extData.description || extData.condition || 'Дані отримано';
  } catch (err) {
    extDescEl.textContent = 'Немає зв’язку з сервером погоди';
  }
}

// Ініціалізація при завантаженні сторінки
document.addEventListener('DOMContentLoaded', () => {
  updateAuthUI();
  fetchWeatherData();
  setInterval(fetchWeatherData, 10000); // Опитування кожні 10 секунд
});
// Інтерактивність фонових котиків
const meowPhrases = ['Мяу! 🐾', 'Муррр 💕', 'Кусь! 😼', 'Ще погладь!'];

document.querySelectorAll('.bg-cat:not(.bg-cat--static)').forEach((cat) => {
  cat.addEventListener('click', () => {
    cat.classList.remove('petted');
    void cat.offsetWidth; // перезапуск анімації
    cat.classList.add('petted');

    const phrase = meowPhrases[Math.floor(Math.random() * meowPhrases.length)];
    const bubble = document.createElement('span');
    bubble.textContent = phrase;
    bubble.style.cssText = `
      position: fixed;
      left: ${cat.getBoundingClientRect().left}px;
      top: ${cat.getBoundingClientRect().top - 28}px;
      background: #ffffff;
      border: 1.5px solid #eedcd1;
      color: #3d2c24;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 600;
      pointer-events: none;
      z-index: 20;
      box-shadow: 0 4px 10px rgba(61, 44, 36, 0.12);
    `;

    document.body.appendChild(bubble);
    setTimeout(() => bubble.remove(), 1100);
  });
});