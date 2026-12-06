const jwt = require('jsonwebtoken');

module.exports = function (req, res, next) {
  // Читаем заголовок Authorization: Bearer <токен>
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Нет доступа: отсутствует токен авторизации' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // Сохраняем данные пользователя в запрос
    next(); // Пропускаем дальше к управлению устройством
  } catch (err) {
    return res.status(401).json({ message: 'Недействительный или просроченный токен' });
  }
};