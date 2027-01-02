const newsListEl = document.getElementById('news-list');
const tickerContentEl = document.getElementById('ticker-content');
const clockEl = document.getElementById('clock');
const bgMusic = document.getElementById('bg-music');

const MAX_VISIBLE_NEWS = 5;       // آخر 5 أخبار على الشاشة
const MAX_TICKER_NEWS = 15;       // آخر 15 خبر في الشريط المتحرك
const NEWS_DISPLAY_INTERVAL_MS = 15000; // كل خبر يصمد 15 ثانية

const newsQueue = [];
let displayedNews = [];
let tickerNews = [];
let isProcessingQueue = false;

// ساعة حية بتوقيت بغداد
function updateClock() {
  const now = new Date();
  clockEl.textContent = now.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour12: false
  });
}
setInterval(updateClock, 1000);
updateClock();

// موسيقى الخلفية
bgMusic.volume = 0.22;
bgMusic.play().catch(() => {});

function playBreakingAlertSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    bgMusic.volume = 0.06;

    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.16);
      gain.gain.setValueAtTime(0.25, ctx.currentTime + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.16);
      osc.stop(ctx.currentTime + idx * 0.16 + 0.46);
    });

    setTimeout(() => {
      bgMusic.volume = 0.22;
    }, 1200);
  } catch (e) {}
}

function createNewsCard(item) {
  const card = document.createElement('div');
  card.className = 'news-card';

  const body = document.createElement('div');
  body.className = 'news-body';

  const meta = document.createElement('div');
  meta.className = 'news-meta';
  const timeFormatted = new Date(item.timestamp).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  meta.innerHTML = `<span class="urgent-tag">عاجل</span><span>@${item.channel}</span><span>•</span><span>${timeFormatted}</span>`;

  const textEl = document.createElement('div');
  textEl.className = 'news-text';
  textEl.textContent = item.text;

  body.appendChild(meta);
  body.appendChild(textEl);
  card.appendChild(body);

  if (item.image) {
    const img = document.createElement('img');
    img.className = 'news-image';
    img.src = item.image;
    img.alt = 'صورة الخبر';
    img.onerror = () => img.remove();
    card.appendChild(img);
  }

  return card;
}

function renderNewsItem(item, playSound = true) {
  displayedNews.unshift(item);
  if (displayedNews.length > MAX_VISIBLE_NEWS) {
    displayedNews = displayedNews.slice(0, MAX_VISIBLE_NEWS);
  }

  tickerNews.unshift(item);
  if (tickerNews.length > MAX_TICKER_NEWS) {
    tickerNews = tickerNews.slice(0, MAX_TICKER_NEWS);
  }

  newsListEl.innerHTML = '';
  displayedNews.forEach((news) => {
    newsListEl.appendChild(createNewsCard(news));
  });

  tickerContentEl.textContent = tickerNews.map((n) => `🔴 ${n.text}`).join('   ✦   ');

  if (playSound) {
    playBreakingAlertSound();
  }
}

function processQueue() {
  if (isProcessingQueue || newsQueue.length === 0) return;
  isProcessingQueue = true;

  const nextItem = newsQueue.shift();
  renderNewsItem(nextItem, true);

  setTimeout(() => {
    isProcessingQueue = false;
    processQueue();
  }, NEWS_DISPLAY_INTERVAL_MS);
}

function connectWS() {
  const ws = new WebSocket(`ws://${location.host}`);

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'init' && Array.isArray(msg.items)) {
      displayedNews = [];
      tickerNews = [];
      msg.items.forEach((item) => renderNewsItem(item, false));
    } else if (msg.type === 'news' && msg.item) {
      newsQueue.push(msg.item);
      processQueue();
    }
  };

  ws.onclose = () => {
    setTimeout(connectWS, 3000);
  };
}

connectWS();