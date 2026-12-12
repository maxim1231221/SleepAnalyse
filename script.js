// ===== Sleep Analyse =====
// Модель: человек засыпает за некоторое время (зависит от экранного времени),
// затем сон идёт циклами по ~90 минут. В начале и в конце цикла сон лёгкий,
// в середине — глубокий. Проснуться в лёгкой фазе — легко, в глубокой — тяжело.

const CYCLE = 90;                         // длина цикла сна, мин
const LIGHT_ZONE = 15;                    // сколько минут у краёв цикла считается лёгким сном
const LATENCY_BY_SCREEN = [15, 20, 30, 40]; // время засыпания в зависимости от гаджетов
const SCREEN_LABELS = ['не пользовался', 'до 30 минут', '30–60 минут', 'весь час и больше'];
const MAX_TIME_IN_BED = 16 * 60;

const $ = (id) => document.getElementById(id);

// ---------- Работа со временем ----------

function parseTime(str) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(str.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function fmtTime(minutes) {
  const t = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

function fmtDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} мин`;
  return m === 0 ? `${h} ч` : `${h} ч ${m} мин`;
}

function validateTimeInput(input) {
  const isValid = parseTime(input.value) !== null;
  input.classList.toggle('invalid', !isValid);
  input.setAttribute('aria-invalid', String(!isValid));

  if (!isValid) {
    $('error').textContent = 'Введи время в формате ЧЧ:ММ, например 23:15';
  } else if ($('error').textContent === 'Введи время в формате ЧЧ:ММ, например 23:15'
    && [...document.querySelectorAll('#bedtime, #waketime')].every((field) => parseTime(field.value) !== null)) {
    $('error').textContent = '';
  }
}

// Автоматически ставим двоеточие: "2330" -> "23:30"
function attachTimeMask(input) {
  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = digits.length > 2 ? digits.slice(0, 2) + ':' + digits.slice(2) : digits;
    input.classList.remove('invalid');
    if ([...document.querySelectorAll('#bedtime, #waketime')].every((field) => parseTime(field.value) !== null)) {
      $('error').textContent = '';
    }
  });
  input.addEventListener('blur', () => {
    // "730" -> "07:30", "7" -> "07:00"
    const digits = input.value.replace(/\D/g, '');
    if (digits.length === 3) input.value = '0' + digits[0] + ':' + digits.slice(1);
    else if (digits.length === 1 || (digits.length === 2 && !input.value.includes(':'))) {
      input.value = digits.padStart(2, '0') + ':00';
    }
    validateTimeInput(input);
  });
}

// ---------- Анализ ----------

function analyse(bed, wake, screen) {
  const timeInBed = (wake - bed + 1440) % 1440;
  const latency = LATENCY_BY_SCREEN[screen];
  const asleep = timeInBed - latency;
  const cycles = Math.floor(asleep / CYCLE);
  const pos = asleep % CYCLE; // минут с начала текущего цикла
  const easy = pos <= LIGHT_ZONE || pos >= CYCLE - LIGHT_ZONE;

  // Что было бы без гаджетов
  const posNoScreen = (timeInBed - LATENCY_BY_SCREEN[0]) % CYCLE;
  const easyNoScreen = posNoScreen <= LIGHT_ZONE || posNoScreen >= CYCLE - LIGHT_ZONE;

  // Баллы
  const h = asleep / 60;
  let durPts;
  if (h >= 8 && h <= 10) durPts = 40;
  else if ((h >= 7 && h < 8) || (h > 10 && h <= 11)) durPts = 30;
  else if (h >= 6 && h < 7) durPts = 18;
  else if (h >= 5 && h < 6) durPts = 10;
  else if (h > 11) durPts = 20;
  else durPts = 4;

  const phasePts = easy ? 25 : 8;

  let bedPts, bedLabel, bedKind;
  if (bed >= 20 * 60 && bed < 23 * 60) { bedPts = 20; bedLabel = 'вовремя'; bedKind = 'good'; }
  else if (bed >= 23 * 60) { bedPts = 13; bedLabel = 'поздновато'; bedKind = 'late'; }
  else if (bed < 2 * 60) { bedPts = 6; bedLabel = 'поздно'; bedKind = 'late'; }
  else if (bed < 6 * 60) { bedPts = 2; bedLabel = 'очень поздно'; bedKind = 'verylate'; }
  else if (bed >= 18 * 60) { bedPts = 15; bedLabel = 'рано'; bedKind = 'early'; }
  else { bedPts = 8; bedLabel = 'дневной сон'; bedKind = 'day'; }

  const scrPts = [15, 11, 6, 2][screen];
  const score = durPts + phasePts + bedPts + scrPts;

  // Прогноз продуктивности
  const durF = durPts / 40, phaseF = easy ? 1 : 0.35, bedF = bedPts / 20, scrF = scrPts / 15;
  const clamp = (v) => Math.max(5, Math.min(100, Math.round(v)));
  const productivity = {
    'Концентрация внимания': clamp(100 * (0.45 * durF + 0.25 * phaseF + 0.15 * scrF + 0.15 * bedF)),
    'Энергия': clamp(100 * (0.55 * durF + 0.3 * phaseF + 0.15 * bedF)),
    'Настроение': clamp(100 * (0.4 * durF + 0.4 * phaseF + 0.2 * scrF)),
    'Память и усвоение материала': clamp(100 * (0.5 * Math.min(cycles / 5, 1) + 0.3 * durF + 0.2 * scrF)),
  };

  return {
    bed, wake, screen, timeInBed, latency, asleep, cycles, pos, easy,
    easyNoScreen, score, bedLabel, bedKind, productivity,
  };
}

// ---------- Персональные советы ----------

function buildAdvice(r) {
  const advice = [];
  const sleepStart = r.bed + r.latency;
  const prevCycleEnd = sleepStart + r.cycles * CYCLE;
  const nextCycleEnd = prevCycleEnd + CYCLE;
  const idealBed = r.wake - LATENCY_BY_SCREEN[0] - 6 * CYCLE;

  // Длительность
  if (r.asleep < 8 * 60) {
    advice.push(['⏰', `Тебе не хватило <b>${fmtDuration(8 * 60 - r.asleep)}</b> до минимальной нормы (8 часов). Чтобы вставать в ${fmtTime(r.wake)} бодрым, ложись около <b>${fmtTime(idealBed)}</b>.`]);
  } else if (r.asleep > 10.5 * 60) {
    advice.push(['🛌', 'Ты спал больше 10 часов. Пересып тоже вызывает вялость и головную боль. Обычно это знак, что организм «отсыпается» после недосыпа — старайся спать одинаково каждый день.']);
  } else {
    advice.push(['✅', 'Длительность сна в норме для подростка (8–10 часов). Так держать!']);
  }

  // Фаза пробуждения
  if (!r.easy) {
    advice.push(['🔔', `Будильник попал на глубокий сон. Лучше было бы поставить его на <b>${fmtTime(prevCycleEnd)}</b> или <b>${fmtTime(nextCycleEnd)}</b> — это концы циклов сна.`]);
    advice.push(['☀️', 'Чтобы быстрее «проснуться» после тяжёлого подъёма: открой шторы, умойся прохладной водой и сделай лёгкую зарядку 5 минут.']);
  } else {
    advice.push(['🌅', 'Ты попал в конец цикла сна — запомни это время и старайся вставать так же.']);
  }

  // Время отбоя
  if (r.bedKind === 'late' || r.bedKind === 'verylate') {
    advice.push(['🌙', 'Ты лёг поздно. Сдвигай время отбоя постепенно — на 15 минут раньше каждые 2–3 дня, пока не начнёшь засыпать до 23:00.']);
  } else if (r.bedKind === 'day') {
    advice.push(['🕶️', 'Сон днём хуже восстанавливает силы, чем ночной: свет сбивает выработку мелатонина. Если приходится спать днём — используй маску для сна и плотные шторы.']);
  }

  // Экранное время
  if (r.screen === 0) {
    advice.push(['📵', 'Отлично, что ты не сидел в телефоне перед сном — это помогает быстро заснуть.']);
  } else if (r.screen === 1) {
    advice.push(['📱', 'Попробуй совсем убрать телефон за 30–60 минут до сна. Если без него никак — включи ночной режим и уменьши яркость.']);
  } else {
    advice.push(['📱', 'Оставляй телефон заряжаться <b>вне спальни</b> и ставь «тихий режим» за час до сна. Вместо скроллинга — книга, музыка или душ.']);
    if (!r.easy && r.easyNoScreen) {
      advice.push(['💡', 'Без гаджетов ты бы заснул быстрее, и в это же время проснулся бы <b>легко</b>. Экранное время буквально сдвинуло твои циклы сна!']);
    }
  }

  // Продуктивность
  if (r.score < 50) {
    advice.push(['🧠', 'Сегодня мозг работает не на полную. Самые сложные задачи делай в 10–12 часов, делай перерывы каждые 45 минут, а энергетики и кофе после 16:00 не пей — они испортят следующую ночь.']);
  } else if (r.score < 75) {
    advice.push(['🧠', 'Продуктивность средняя. Короткий дневной сон на 20 минут (не больше!) после школы поможет восстановиться.']);
  } else {
    advice.push(['🚀', 'Ты хорошо выспался — сегодня отличный день для учёбы, контрольных и новых задач.']);
  }

  advice.push(['📅', 'Ложись и вставай в одно и то же время даже в выходные — это самый надёжный способ просыпаться легко.']);
  return advice;
}

// ---------- Отрисовка ----------

function scoreColor(v) {
  return v >= 75 ? 'var(--good)' : v >= 50 ? 'var(--mid)' : 'var(--bad)';
}

function render(r) {
  // Вердикт
  const verdict = $('verdict');
  verdict.className = 'card verdict ' + (r.easy ? 'good' : 'bad');
  if (r.easy) {
    $('verdict-emoji').textContent = '😊';
    $('verdict-title').textContent = 'Ты проснулся легко!';
    const where = r.pos <= LIGHT_ZONE && r.cycles > 0
      ? `сразу после окончания ${r.cycles}-го цикла сна`
      : `в конце ${r.cycles + 1}-го цикла сна`;
    let text = `Пробуждение пришлось ${where} — на фазу лёгкого сна. Мозг уже был готов проснуться.`;
    if (r.asleep < 7 * 60) text += ' Но сна было мало, поэтому ближе к обеду может накатить усталость.';
    $('verdict-text').textContent = text;
  } else {
    $('verdict-emoji').textContent = '😫';
    $('verdict-title').textContent = 'Ты проснулся разбитым';
    $('verdict-text').textContent =
      `Ты проснулся посреди ${r.cycles + 1}-го цикла сна (через ${r.pos} мин после его начала), во время глубокого сна. ` +
      'Отсюда тяжесть и «туман в голове» — это называется инерцией сна.';
  }

  // Оценка
  const ring = $('score-ring');
  ring.style.setProperty('--c', scoreColor(r.score));
  animateNumber(r.score, (v) => {
    $('score-value').textContent = v;
    ring.style.setProperty('--p', v);
  });
  $('stat-duration').textContent = fmtDuration(r.asleep);
  $('stat-cycles').textContent = r.cycles;
  $('stat-latency').textContent = `~${r.latency} мин`;
  $('stat-bedtime').textContent = `${fmtTime(r.bed)} · ${r.bedLabel}`;

  renderTimeline(r);

  // Экранное время
  const extra = r.latency - LATENCY_BY_SCREEN[0];
  let screenText;
  if (r.screen === 0) {
    screenText = 'Ты не пользовался гаджетами перед сном, поэтому заснул примерно за 15 минут — это норма. Без синего света экрана организм спокойно вырабатывает мелатонин — гормон сна.';
  } else {
    screenText = `Перед сном ты провёл с гаджетами ${SCREEN_LABELS[r.screen]}. Синий свет экрана подавляет выработку мелатонина, а соцсети и игры возбуждают мозг. ` +
      `Из-за этого ты засыпал примерно <b>на ${extra} мин дольше</b> обычного и потерял часть отдыха.`;
    if (r.easy !== r.easyNoScreen) {
      screenText += r.easyNoScreen
        ? ' Без телефона ты бы проснулся <b>легко</b>, а не разбитым!'
        : ' Интересно, что в этот раз сдвиг циклов случайно сыграл тебе на руку — но рассчитывать на это не стоит.';
    }
  }
  $('screen-text').innerHTML = screenText;

  // Продуктивность
  const productivityMeta = {
    'Концентрация внимания': ['Насколько легко будет удерживать внимание на одной задаче.'],
    'Энергия': ['Запас сил для учёбы, движения и обычных дел.'],
    'Настроение': ['Вероятная эмоциональная устойчивость в течение дня.'],
    'Память и усвоение материала': ['Насколько хорошо мозг готов запоминать новое.'],
  };
  $('meters').innerHTML = Object.entries(r.productivity).map(([name, v]) => {
    const [hint] = productivityMeta[name];
    return `
    <div>
      <div class="meter-head"><span class="meter-name">${name}</span><span>${v}%</span></div>
      <p class="meter-hint">${hint}</p>
      <div class="meter-bar"><div class="meter-fill" data-w="${v}" style="background:${scoreColor(v)}"></div></div>
    </div>`;
  }).join('');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    document.querySelectorAll('.meter-fill').forEach((el) => { el.style.width = el.dataset.w + '%'; });
  }));

  // Идеальное время (при засыпании за 15 минут)
  const lat = LATENCY_BY_SCREEN[0];
  $('ideal-bed-label').textContent = fmtTime(r.bed);
  $('ideal-wake-label').textContent = fmtTime(r.wake);
  $('ideal-wake').innerHTML = [4, 5, 6, 7]
    .map((n) => pill(r.bed + lat + n * CYCLE, n)).join('');
  $('ideal-bed').innerHTML = [7, 6, 5, 4]
    .map((n) => pill(r.wake - lat - n * CYCLE, n)).join('');

  // Советы
  const adviceGroups = [
    { title: 'Сегодня', icon: '☀️', items: [] },
    { title: 'Перед сном', icon: '🌙', items: [] },
    { title: 'На будущее', icon: '✨', items: [] },
  ];
  const todayIcons = new Set(['😊', '😫', '✅', '🌅', '🔔', '☀️', '🧠', '🚀']);
  const bedtimeIcons = new Set(['📱', '📵', '💡', '🕶️']);
  buildAdvice(r).forEach(([icon, text], index) => {
    const group = todayIcons.has(icon) ? adviceGroups[0] : bedtimeIcons.has(icon) ? adviceGroups[1] : adviceGroups[2];
    const priority = index === 0 || (group.title === 'Перед сном' && !group.items.length);
    group.items.push(`<li${priority ? ' class="priority"' : ''}><span class="icon" aria-hidden="true">${icon}</span><span>${text}</span></li>`);
  });
  $('advice-list').innerHTML = `<div class="advice-groups">${adviceGroups.filter((group) => group.items.length).map((group) => `
    <section class="advice-group"><h3><span aria-hidden="true">${group.icon}</span>${group.title}</h3><ul>${group.items.join('')}</ul></section>`).join('')}</div>`;
}

function pill(time, n) {
  const best = n === 6;
  return `<div class="time-pill${best ? ' best' : ''}">${best ? '⭐ ' : ''}${fmtTime(time)}<small>${n} циклов · ${fmtDuration(n * CYCLE + LATENCY_BY_SCREEN[0])}</small></div>`;
}

function renderTimeline(r) {
  const totalCycles = Math.ceil(r.asleep / CYCLE) || 1;
  const total = r.latency + totalCycles * CYCLE; // показываем последний цикл целиком
  const pct = (m) => (m / total) * 100 + '%';

  let html = `<div class="tl-latency" style="width:${pct(r.latency)}" title="Засыпание · около ${r.latency} минут"></div>`;
  for (let i = 0; i < totalCycles; i++) {
    html += `<div class="tl-cycle" style="width:${pct(CYCLE)}" title="Цикл ${i + 1}: лёгкий → глубокий → лёгкий"><span>${i + 1}</span></div>`;
  }
  html += `<div class="tl-wake" style="left:${pct(r.timeInBed)}" title="Пробуждение ${fmtTime(r.wake)}"></div>`;
  const timeline = $('timeline');
  timeline.innerHTML = html;
  timeline.setAttribute('aria-label', `Отбой в ${fmtTime(r.bed)}, засыпание около ${r.latency} мин, полных циклов сна: ${r.cycles}, пробуждение в ${fmtTime(r.wake)}. Каждый цикл: лёгкий, глубокий и снова лёгкий сон.`);

  $('tl-start').textContent = `Отбой ${fmtTime(r.bed)}`;
  $('tl-end').textContent = `Пробуждение ${fmtTime(r.wake)} · конец цикла ${fmtTime(r.bed + total)}`;
}

function animateNumber(target, cb) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    cb(target);
    return;
  }
  const start = performance.now();
  const dur = 1000;
  function step(now) {
    const t = Math.min(1, (now - start) / dur);
    cb(Math.round(target * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ---------- Обработчики ----------

const bedInput = $('bedtime');
const wakeInput = $('waketime');
const steps = document.querySelectorAll('.stepper .step');
const mobileLayout = window.matchMedia('(max-width: 640px)');
attachTimeMask(bedInput);
attachTimeMask(wakeInput);

bedInput.addEventListener('keydown', (event) => {
  if (!mobileLayout.matches || event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  wakeInput.focus();
});

function showStage(index) {
  $('input-card').hidden = index !== 0;
  $('results').hidden = index !== 1;
  steps[index].classList.add('is-active');
  steps[index].setAttribute('aria-current', 'step');
  steps[1 - index].classList.remove('is-active');
  steps[1 - index].removeAttribute('aria-current');

  const section = $(index === 0 ? 'input-card' : 'results');
  section.focus({ preventScroll: true });
  const scrollTarget = mobileLayout.matches ? section : document.body;
  scrollTarget.scrollIntoView();
}

$('sleep-form').addEventListener('submit', (e) => {
  e.preventDefault();
  // Применяем автодополнение, если пользователь нажал Enter не выходя из поля
  bedInput.dispatchEvent(new Event('blur'));
  wakeInput.dispatchEvent(new Event('blur'));

  const bed = parseTime(bedInput.value);
  const wake = parseTime(wakeInput.value);
  const error = $('error');

  bedInput.classList.toggle('invalid', bed === null);
  wakeInput.classList.toggle('invalid', wake === null);
  if (bed === null || wake === null) {
    error.textContent = 'Введи время в формате ЧЧ:ММ, например 23:15';
    return;
  }

  const screen = Number(document.querySelector('input[name="screen"]:checked').value);
  const timeInBed = (wake - bed + 1440) % 1440;
  if (timeInBed < LATENCY_BY_SCREEN[screen] + 30) {
    error.textContent = 'Сон слишком короткий для анализа. Проверь, правильно ли введено время.';
    return;
  }
  if (timeInBed > MAX_TIME_IN_BED) {
    error.textContent = 'Получилось больше 16 часов. Проверь время отбоя и пробуждения.';
    return;
  }

  render(analyse(bed, wake, screen));
  showStage(1);
});

$('restart').addEventListener('click', () => {
  showStage(0);
});

function setupSegmentedControl(control) {
  const options = [...control.querySelectorAll('input')];
  let gesture;

  function preview(position, selected = Math.round(position)) {
    control.style.setProperty('--offset', (position * 100) + '%');
    options.forEach((option, index) => {
      option.parentElement.classList.toggle('preview', index === selected);
    });
  }

  function sync() {
    preview(options.findIndex(option => option.checked));
  }

  function dragTo(x) {
    // Keep the original grip point, even when grabbing the edge of a segment.
    const raw = gesture.origin + (x - gesture.start) / gesture.width;
    const position = Math.max(0, Math.min(options.length - 1, raw));
    // A small dead band prevents jitter around the midpoint.
    if (Math.abs(position - gesture.index) >= 0.58) {
      gesture.index = Math.round(position);
    }
    preview(position, gesture.index);
  }

  control.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    control.classList.toggle('touch-input', event.pointerType === 'touch');
    const { left, width } = options[0].parentElement.getBoundingClientRect();
    const origin = Math.max(0, Math.min(options.length - 1, Math.floor((event.clientX - left) / width)));
    gesture = { id: event.pointerId, start: event.clientX, width, origin, index: origin, dragging: false };
    control.setPointerCapture(event.pointerId);
    control.classList.add('pressed');
    preview(origin);
  });

  control.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.dragging && Math.abs(event.clientX - gesture.start) < 5) return;
    gesture.dragging = true;
    control.classList.add('dragging');
    dragTo(event.clientX);
  });

  function finish(event) {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.dragging && event.type === 'pointerup') dragTo(event.clientX);
    const option = options[gesture.index];
    gesture = null;
    control.classList.remove('pressed', 'dragging');
    if (event.type === 'pointerup') {
      if (event.pointerType === 'mouse') option.focus({ preventScroll: true });
      option.click();
    }
    sync();
  }

  // Pointer selection is committed on release. Ignore a subsequent label click.
  control.addEventListener('click', event => {
    if (event.detail > 0 && event.target !== control) event.preventDefault();
  });
  control.addEventListener('pointerup', finish);
  control.addEventListener('pointercancel', finish);
  control.addEventListener('lostpointercapture', finish);
  control.addEventListener('change', sync);
  document.addEventListener('keydown', () => control.classList.remove('touch-input'));
  window.addEventListener('pageshow', sync);
  sync();
  control.classList.add('ready');
}

const themeControl = document.querySelector('.theme-control');
const themeRoot = document.documentElement;
const themeColor = document.querySelector('meta[name="theme-color"]');

function syncThemeControl() {
  const theme = themeRoot.dataset.theme || 'dark';
  themeControl.querySelector(`input[value="${theme}"]`).checked = true;
}

syncThemeControl();
window.addEventListener('pageshow', syncThemeControl);
themeControl.addEventListener('change', event => {
  const theme = event.target.value;
  themeRoot.dataset.theme = theme;
  themeColor.content = theme === 'light' ? '#f4f6ff' : '#080d22';
  try {
    localStorage.setItem('sleepanalyse-theme', theme);
  } catch {
    // The theme still works when storage is unavailable.
  }
});

document.querySelectorAll('.chips').forEach(setupSegmentedControl);
