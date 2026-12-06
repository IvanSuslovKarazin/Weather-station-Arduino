require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');

// Модели и Middleware
const Weather = require('./models/Weather');
const User = require('./models/User');
const DeviceState = require('./models/DeviceState');
const authMiddleware = require('./middleware/authMiddleware');

const app = express();

app.use(cors());
app.use(express.json());

// Проверка работоспособности сервера
app.get('/', (req, res) => {
  res.json({ status: 'OK', message: 'Weather Station Backend is running!' });
});

// ==========================================
// ШАГ 4: АВТОРИЗАЦИЯ И БЕЗОПАСНОСТЬ (JWT)
// ==========================================

// 1. Регистрация пользователя
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: 'Заполните все поля: username, email, password' });
    }

    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      return res.status(400).json({ message: 'Пользователь с таким email или именем уже существует' });
    }

    // Шифруем пароль
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = new User({
      username,
      email,
      password: hashedPassword
    });

    await newUser.save();

    // Обязательно удаляем поле password перед отправкой ответа
    const userResponse = newUser.toObject();
    delete userResponse.password;

    res.status(201).json({
      message: 'Регистрация успешна',
      user: userResponse
    });
  } catch (err) {
    res.status(500).json({ message: 'Ошибка сервера при регистрации', error: err.message });
  }
});

// 2. Вход (Логин) и выдача JWT-токена
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Введите email и пароль' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'Неверный email или пароль' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Неверный email или пароль' });
    }

    // Генерируем JWT-токен
    const token = jwt.sign(
      { id: user._id, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const userResponse = user.toObject();
    delete userResponse.password;

    res.json({
      message: 'Вход выполнен успешно',
      token,
      user: userResponse
    });
  } catch (err) {
    res.status(500).json({ message: 'Ошибка сервера при входе', error: err.message });
  }
});

// ==========================================
// ШАГ 3: API ДАТЧИКОВ ПОГОДЫ
// ==========================================

// 1. Приём данных с Arduino (от Участника 1)
app.post('/api/weather', async (req, res) => {
  try {
    const { temperature, humidity, light } = req.body;

    if (temperature === undefined || humidity === undefined || light === undefined) {
      return res.status(400).json({ message: 'Необходимы поля temperature, humidity и light' });
    }

    const record = new Weather({ temperature, humidity, light });
    await record.save();

    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ message: 'Ошибка сохранения данных датчиков', error: err.message });
  }
});

// 2. Получение последних актуальных показаний (для Участника 3)
app.get('/api/weather/current', async (req, res) => {
  try {
    const latest = await Weather.findOne().sort({ createdAt: -1 });
    if (!latest) {
      return res.status(404).json({ message: 'Данных с датчиков пока нет' });
    }
    res.json(latest);
  } catch (err) {
    res.status(500).json({ message: 'Ошибка получения текущих данных', error: err.message });
  }
});

// 3. Получение истории показаний для графиков (для Участника 4)
app.get('/api/weather/history', async (req, res) => {
  try {
    const { period } = req.query; // '1h', '24h', '7d'
    const now = new Date();
    let startTime = new Date(now.getTime() - 24 * 60 * 60 * 1000); // по умолчанию 24 часа

    if (period === '1h') {
      startTime = new Date(now.getTime() - 60 * 60 * 1000);
    } else if (period === '7d') {
      startTime = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }

    const history = await Weather.find({ createdAt: { $gte: startTime } }).sort({ createdAt: 1 });
    res.json(history);
  } catch (err) {
    res.status(500).json({ message: 'Ошибка получения истории погоды', error: err.message });
  }
});

// ==========================================
// ШАГ 3 + 4: УПРАВЛЕНИЕ УСТРОЙСТВОМ (LED / LCD)
// ==========================================

// Вспомогательная функция: получить или создать единственную запись состояния устройства
async function getOrCreateDeviceState() {
  let state = await DeviceState.findOne();
  if (!state) {
    state = new DeviceState();
    await state.save();
  }
  return state;
}

// 1. Отправка новых команд с сайта (ЗАЩИЩЕНО JWT-токеном!)
app.post('/api/device/control', authMiddleware, async (req, res) => {
  try {
    const { led, lcdText, interval } = req.body;
    const state = await getOrCreateDeviceState();

    if (typeof led === 'boolean') state.led = led;
    if (typeof lcdText === 'string') state.lcdText = lcdText.slice(0, 16);
    if (typeof interval === 'number' && interval > 0) state.interval = interval;
    state.updatedAt = new Date();

    await state.save();

    res.json({
      led: state.led,
      lcdText: state.lcdText,
      interval: state.interval
    });
  } catch (err) {
    res.status(500).json({ message: 'Ошибка обновления команд устройства', error: err.message });
  }
});

// 2. Синхронизация команд для Arduino через POST
app.post('/api/device/commands', async (req, res) => {
  try {
    const state = await getOrCreateDeviceState();
    res.json({
      led: state.led,
      lcdText: state.lcdText,
      interval: state.interval
    });
  } catch (err) {
    res.status(500).json({ message: 'Ошибка получения команд', error: err.message });
  }
});

// Дублируем для GET-запросов
app.get('/api/device/commands', async (req, res) => {
  try {
    const state = await getOrCreateDeviceState();
    res.json({
      led: state.led,
      lcdText: state.lcdText,
      interval: state.interval
    });
  } catch (err) {
    res.status(500).json({ message: 'Ошибка получения команд', error: err.message });
  }
});

// ==========================================
// ШАГ 5: ВНЕШНЯЯ ПОГОДА (OpenWeatherMap)
// ==========================================
app.get('/api/weather/external', async (req, res) => {
  try {
    const city = req.query.city || 'Kharkiv';
    const apiKey = process.env.WEATHER_API_KEY;

    if (!apiKey || apiKey === 'пока_пусто') {
      return res.status(500).json({ message: 'Не задан WEATHER_API_KEY в файле .env' });
    }

    const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&units=metric&lang=ru&appid=${apiKey}`;
    const response = await axios.get(url);
    const data = response.data;

    res.json({
      city: data.name,
      temperature: data.main.temp,
      humidity: data.main.humidity,
      description: data.weather[0].description,
      icon: data.weather[0].icon
    });
  } catch (err) {
    res.status(500).json({
      message: 'Ошибка получения внешней погоды',
      error: err.response ? err.response.data.message : err.message
    });
  }
});

// ==========================================
// ЗАПУСК СЕРВЕРА
// ==========================================
const PORT = process.env.PORT || 5000;

mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('✅ Успешное подключение к MongoDB Atlas');
    app.listen(PORT, () => {
      console.log(`🚀 Сервер запущен на порту ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('❌ Ошибка подключения к MongoDB:', err.message);
  });