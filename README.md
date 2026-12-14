# TCDD Bilet Yakala

Watches TCDD train routes and sends you a Telegram message when a seat opens on a sold-out trip. You can control it from a web panel or from Telegram. The interface is in Turkish.

This is a personal project and has no connection to TCDD Taşımacılık.

## How it works

1. You pick a route, date and time range in the web panel, or send `/kur` to the Telegram bot.
2. The app opens a real browser session with Puppeteer, reads the session token the e-bilet site uses, and refreshes it before it expires.
3. It checks your trips at a fixed interval, 2 minutes by default. The interval can be set between 2 and 720 minutes, and cannot go below 2 so the app doesn't put load on the public system.
4. When economy seats open on a trip you watch, you get a Telegram message with the train, date, route and number of free seats.

Because it checks at an interval, a seat can be found up to one interval after it opens.

## Features

- Web panel and Telegram bot share the same watches
- Round trips, with a check that the return leaves after the outbound arrives
- The panel shows availability and price for every cabin class
- Watches are saved to `database.json` and resume after a restart
- Telegram commands: `/kur`, `/aktifler`, `/durdur`, `/durum`, `/ayar <minutes>`

## Stack

Node.js 18+ · Express · Puppeteer · node-telegram-bot-api · plain HTML, CSS and JS for the panel · JSON file storage

## Run locally

You need Node.js 18+, a Telegram bot token from [@BotFather](https://t.me/BotFather) and your Telegram chat ID.

```bash
npm install
cp .env.example .env
node main.js
```

Then open [localhost:3000](http://localhost:3000).

| Variable | Required | Notes |
|:--|:--:|:--|
| `TELEGRAM_TOKEN` | yes | Bot token |
| `TELEGRAM_CHAT_ID` | yes | Where notifications go |
| `TCDD_BROWSER_PATH` | | Path to Chrome or Edge. Leave empty to use Puppeteer's Chromium |
| `BOT2_INTERVAL_MS` | | Check interval in ms, default `120000` |
| `PORT` | | Panel port, default `3000` |

To keep it running on a server, use a process manager such as PM2: `pm2 start main.js --name tcdd-bot`.

## Project structure

```
main.js            Telegram bot, Express server and watch scheduler
ebilet-session.js  Puppeteer session and token refresh
public/            web panel
database.json      saved users and watches
```

## Use responsibly

Use it for your own trips. Don't lower the interval or run it for resale. You are responsible for how you use it.
