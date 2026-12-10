// Builds profile.svg: an animated, iMessage-style "chat" for the GitHub profile.
// Run daily by .github/workflows/readme.yml so the weather and day stay current.
// No dependencies: needs Node 18+ (built-in fetch).
// The Inter font is embedded from fonts/ (SIL Open Font License, see fonts/OFL.txt).

import { readFileSync, writeFileSync } from 'node:fs'

// ---------------------------------------------------------------------------
// Edit these
// ---------------------------------------------------------------------------
const CITY = 'Durham, UK'
const LATITUDE = 54.7761 // set to null to skip the weather lookup
const LONGITUDE = -1.5773
const JOB_START = new Date(2026, 7, 1) // 1 August 2026 (months count from 0)

// One entry per bubble: a string, or { text, image } to show a picture under the text.
// Placeholders filled in below: {city} {degC} {degF} {weather} {day} {jobTime}
const MESSAGES = [
  "Hi, I'm Dan 🙋🏻‍♂️",
  "I live in {city} – it's supposed to be {degC}°\u00A0C ({degF}°\u00A0F) and {weather} here today.",
  "I'm a Principal Platform Engineer, and I've been at Simpson\u00A0Associates for {jobTime} now.",
  {
    text: "I'm also a Golden Kubestronaut 🚀",
    // Official CNCF artwork (github.com/cncf/artwork). Add dark: 'file.svg' for a dark-mode version.
    image: { light: 'golden-kubestronaut-color.svg', width: 260 },
  },
  'You can reach me on LinkedIn at linkedin.com/in/danfarrall',
  'Enjoy your {day}! ✌🏻',
]
// ---------------------------------------------------------------------------

// WMO weather codes → emoji (https://open-meteo.com/en/docs)
const WEATHER = {
  0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️', 45: '🌫️', 48: '🌫️',
  51: '🌦️', 53: '🌦️', 55: '🌧️', 56: '🌧️', 57: '🌧️',
  61: '🌧️', 63: '🌧️', 65: '🌧️', 66: '🌧️', 67: '🌧️',
  71: '🌨️', 73: '🌨️', 75: '❄️', 77: '🌨️',
  80: '🌦️', 81: '🌧️', 82: '⛈️', 85: '🌨️', 86: '❄️',
  95: '⛈️', 96: '⛈️', 99: '⛈️',
}

async function getWeather() {
  if (LATITUDE == null || LONGITUDE == null) return null
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${LATITUDE}&longitude=${LONGITUDE}` +
    '&daily=temperature_2m_max,weather_code&timezone=auto'
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const { daily } = await res.json()
    const degC = Math.round(daily.temperature_2m_max[0])
    return {
      degC,
      degF: Math.round((degC * 9) / 5 + 32),
      weather: WEATHER[daily.weather_code[0]] ?? '🌡️',
    }
  } catch (err) {
    console.warn(`Weather lookup failed (${err.message}); skipping that message.`)
    return null
  }
}

// "4 months", "1 year", "2 years and 3 months"
function timeSince(start, now = new Date()) {
  let months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth()
  if (now.getDate() < start.getDate()) months--
  if (months < 1) return 'less than a month'
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
  const years = Math.floor(months / 12)
  const rest = months % 12
  if (!years) return plural(rest, 'month')
  return rest ? `${plural(years, 'year')} and ${plural(rest, 'month')}` : plural(years, 'year')
}

// --- Layout -----------------------------------------------------------------
const WIDTH = 550
const FONT_SIZE = 18
const LINE_HEIGHT = 23
const PAD_X = 15
const PAD_Y = 10
const MAX_TEXT_WIDTH = 440
const GAP = 8
const STEP = 1.6 // seconds between messages
const TYPING = 1.0 // how long the "…" shows before each message

const LETTER_SPACING = -0.01 // em
const fontFile = (name) => new URL(`./fonts/${name}`, import.meta.url)
const FONT_BASE64 = readFileSync(fontFile('Inter-Regular-latin.woff2')).toString('base64')
const { unitsPerEm, widths: INTER } = JSON.parse(readFileSync(fontFile('inter-widths.json'), 'utf8'))

const emojiRe = /\p{Extended_Pictographic}/u
// Exact Inter advance widths; unknown characters get a generous average.
function charWidth(ch) {
  if (/[\uFE0F\u200D]/.test(ch)) return 0
  const em = (INTER[ch] ?? 600) / unitsPerEm
  return (em + LETTER_SPACING) * FONT_SIZE
}
// Measure by grapheme so a combined emoji (skin tone, ZWJ sequence) counts once.
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })
const measure = (s) =>
  [...graphemes.segment(s)].reduce(
    (w, { segment }) =>
      w + (emojiRe.test(segment) ? FONT_SIZE * 1.25 : [...segment].reduce((a, ch) => a + charWidth(ch), 0)),
    0
  )

function wrap(text) {
  const lines = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && measure(next) > MAX_TEXT_WIDTH) {
      lines.push(line)
      line = word
    } else line = next
  }
  lines.push(line)
  return lines
}

const esc = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function typingBubble(y, i) {
  const dots = [27, 42, 57]
    .map(
      (cx, d) =>
        `<circle cx="${cx}" cy="21" r="5" class="dot" style="animation-delay:${d * 0.2}s"/>`
    )
    .join('')
  return `
  <g transform="translate(10 ${y})">
    <g class="typing" style="animation-delay:${(i * STEP).toFixed(2)}s">
      <rect class="bubble" x="8" width="70" height="42" rx="21"/>
      <circle class="bubble" cx="13.5" cy="33" r="7.5"/>
      <circle class="bubble" cx="3.5" cy="42" r="3.5"/>
      ${dots}
    </g>
  </g>`
}

// Embeds an SVG from assets/ and returns its size at the requested width.
function loadImage({ light, dark, width }) {
  const read = (name) => readFileSync(new URL(`./assets/${name}`, import.meta.url), 'utf8')
  const lightSvg = read(light)
  const [, , vbW, vbH] = lightSvg.match(/viewBox="([^"]+)"/)[1].split(/[\s,]+/).map(Number)
  const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  return { width, height: Math.round((width * vbH) / vbW), light: uri(lightSvg), dark: dark && uri(read(dark)) }
}

const IMAGE_GAP = 8

function bubbleHeight({ lines, image }) {
  return lines.length * LINE_HEIGHT + PAD_Y * 2 - 4 + (image ? image.height + IMAGE_GAP : 0)
}

function messageBubble(msg, y, i) {
  const { lines, image } = msg
  const textW = Math.max(...lines.map(measure))
  const w = Math.ceil(Math.max(textW, image?.width ?? 0) + PAD_X * 2)
  const h = bubbleHeight(msg)
  const text = lines
    .map((l, n) => `<text x="${PAD_X}" y="${PAD_Y + 17 + n * LINE_HEIGHT}">${esc(l)}</text>`)
    .join('')
  const imgY = lines.length * LINE_HEIGHT + PAD_Y - 4 + IMAGE_GAP
  const tag = (href, cls) =>
    `\n      <image${cls ? ` class="${cls}"` : ''} x="${PAD_X}" y="${imgY}" width="${image.width}" height="${image.height}" href="${href}"/>`
  const img = !image
    ? ''
    : image.dark
      ? tag(image.light, 'light-only') + tag(image.dark, 'dark-only')
      : tag(image.light)
  return `
  <g transform="translate(10 ${y})">
    <g class="msg" style="animation-delay:${(i * STEP + TYPING).toFixed(2)}s">
      <rect class="bubble" width="${w}" height="${h}" rx="18"/>
      ${text}${img}
    </g>
  </g>`
}

// --- Build ------------------------------------------------------------------
const weather = await getWeather()
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(new Date())

const fill = (m) =>
  m
    .replaceAll('{city}', CITY)
    .replaceAll('{day}', day)
    .replaceAll('{jobTime}', timeSince(JOB_START))
    .replaceAll('{degC}', weather?.degC)
    .replaceAll('{degF}', weather?.degF)
    .replaceAll('{weather}', weather?.weather)

const messages = MESSAGES.map((m) => (typeof m === 'string' ? { text: m } : m))
  .filter(({ text }) => weather || !/\{(degC|degF|weather)\}/.test(text))
  .map(({ text, image }) => ({ lines: wrap(fill(text)), image: image && loadImage(image) }))

let y = 0
const parts = []
messages.forEach((m, i) => {
  parts.push(typingBubble(y, i), messageBubble(m, y, i))
  y += bubbleHeight(m) + GAP
})
const height = y + 4

const svg = `<svg width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <title>Hi, I'm Dan</title>
  <style>
    @font-face {
      font-family: 'Inter';
      font-weight: 400;
      src: url(data:font/woff2;base64,${FONT_BASE64}) format('woff2');
    }
    .bubble { fill: #e9e9eb; }
    .dark-only { display: none; }
    .dot { fill: #999; animation: pulse 1s infinite; }
    text {
      fill: #242424;
      font-size: ${FONT_SIZE}px;
      font-family: 'Inter', 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
      letter-spacing: ${LETTER_SPACING}em;
    }
    .typing { opacity: 0; animation: typing ${TYPING + 0.1}s ease-in-out both; }
    .msg { opacity: 0; animation: pop 0.25s ease-out both; }
    @keyframes typing { 0%, 100% { opacity: 0; } 20%, 85% { opacity: 1; } }
    @keyframes pop {
      from { opacity: 0; transform: translateY(5px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    @keyframes pulse { 0%, 100% { opacity: 0.5; } 50% { opacity: 1; } }
    @media (prefers-color-scheme: dark) {
      .bubble { fill: #3b3b3d; }
      text { fill: #dcdcdc; }
      .light-only { display: none; }
      .dark-only { display: inline; }
    }
    @media (prefers-reduced-motion: reduce) {
      .typing { display: none; }
      .msg { animation: none; opacity: 1; }
    }
  </style>${parts.join('')}
</svg>
`

writeFileSync(new URL('./profile.svg', import.meta.url), svg)
console.log(`Wrote profile.svg (${messages.length} messages, ${height}px tall)`)
