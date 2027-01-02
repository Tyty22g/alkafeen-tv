const express = require('express');
const http = require('http');
const path = require('path');
const cheerio = require('cheerio');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// قنوات تيليغرام (يمكنك إضافة أكثر من قناة مفصولة بفاصلة)
const CHANNELS = (process.env.TELEGRAM_CHANNELS || 'AjaNews')
  .split(',')
  .map((c) => c.trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\/(s\/)?/, ''))
  .filter(Boolean);

const FETCH_INTERVAL_MS = 60 * 1000; // كل دقيقة
const seenIds = new Set();
const newsHistory = []; // يحتفظ بآخر 15 خبر للشريط والأحدث 5 للعرض

app.use(express.static(path.join(__dirname, 'public')));

function cleanText(text) {
  return text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/@\w+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchChannel(channel) {
  const url = `https://t.me/s/${channel}`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    if (!res.ok) return [];
    const html = await res.text();
    const $ = cheerio.load(html);
    const items = [];

    $('.tgme_widget_message_wrap').each((_, el) => {
      const msgEl = $(el).find('.tgme_widget_message');
      const dataPost = msgEl.attr('data-post');
      if (!dataPost || seenIds.has(dataPost)) return;

      const rawText = $(el).find('.tgme_widget_message_text').text();
      const text = cleanText(rawText);
      if (!text || text.length < 10) return;

      let image = null;
      const photoStyle = $(el).find('.tgme_widget_message_photo_wrap').attr('style');
      if (photoStyle) {
        const match = photoStyle.match(/url\(['"]?(.*?)['"]?\)/);
        if (match && match[1]) image = match[1];
      }

      const timeStr = $(el).find('time.time').attr('datetime') || new Date().toISOString();

      items.push({
        id: dataPost,
        channel,
        text,
        image,
        timestamp: timeStr
      });
    });

    return items;
  } catch (err) {
    console.error(`Error fetching ${channel}:`, err.message);
    return [];
  }
}

function broadcast(payload) {
  const data = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(data);
    }
  });
}

async function pollAllChannels(isInitial = false) {
  let newItems = [];
  for (const ch of CHANNELS) {
    const items = await fetchChannel(ch);
    for (const item of items) {
      seenIds.add(item.id);
      newItems.push(item);
    }
  }

  if (newItems.length === 0) return;

  newItems.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  if (isInitial) {
    const initialBatch = newItems.slice(-15);
    newsHistory.push(...initialBatch);
    return;
  }

  for (const item of newItems) {
    newsHistory.push(item);
    if (newsHistory.length > 15) newsHistory.shift();
    broadcast({ type: 'news', item });
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'init', items: newsHistory.slice(-15) }));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
  console.log(`LIVE 24 server running on http://localhost:${PORT}`);
  console.log(`Monitoring Telegram channels: ${CHANNELS.join(', ')}`);
  await pollAllChannels(true);
  setInterval(() => pollAllChannels(false), FETCH_INTERVAL_MS);
});