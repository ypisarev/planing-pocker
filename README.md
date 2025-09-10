# Plain Poker (таймінг)

Просте онлайн-голосування у стилі Planning/Plain Poker з кімнатами та роллю PM (Project Manager).

## Быстрый старт на Linux (Docker)

Требуется: Docker + Docker Compose (plugin).

```bash
# В корне проекта
docker compose up -d --build

# Остановить
docker compose down
```

Откройте в браузере: http://localhost:3000

### Кімнати та PM
- Для створення кімнати відкрийте: http://localhost:3000/pm.html і натисніть «Створити».
- Ви отримаєте дві лінки:
  - Учасники: `/?room=<id>` (можуть тільки голосувати)
  - PM: `/?room=<id>&pm=1&key=<pmKey>` (може старт/стоп раунд, задавати тривалість)

### Налаштування часу раунду
- Поле поряд зі «Старт» приймає тривалість у секундах (тільки цифри).
- Обмеження: 5…3600 секунд.

## Переменные окружения
- `PORT` — порт веб-сервера (по умолчанию 3000).
- `REDIS_URL` — URL Redis для Socket.IO-адаптера (по умолчанию используется встроенный Redis из docker-compose: `redis://redis:6379`).

docker-compose.yml уже содержит сервис `redis` и проброс порта `3000:3000`.

## Запуск без Docker (native)
Требуется: Node.js 18+ (рекомендовано 20+), npm.

```bash
# Установка зависимостей
npm install --omit=dev

# Запуск
NODE_ENV=production PORT=3000 node server.js
```

Затем откройте http://localhost:3000

## Развёртывание
- За обратным прокси (nginx/traefik) убедитесь, что прокси передаёт заголовки `X-Forwarded-*`.