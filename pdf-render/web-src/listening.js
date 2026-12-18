/* Independent listening practice. Never register these responses with written grading. */
document.addEventListener('DOMContentLoaded', () => {
  'use strict';
  const root = document.getElementById('listening');
  if (!root) return;
  const find = selector => root.querySelector(selector);
  const all = selector => [...root.querySelectorAll(selector)];
  const audio = find('audio');
  const player = find('.listen-player');
  const items = all('.listen-item');
  const lines = all('[data-cue]');
  const choices = all('input[type=radio]');
  const banner = document.querySelector('.reader-subbar');
  const subject = banner?.querySelector('a[href="#listening"]');
  const toggle = find('#listen-toggle');
  const replay = find('#listen-replay');
  const seek = find('#listen-seek');
  const speed = find('#listen-speed');
  const continuous = find('#listen-continuous');
  const current = find('#listen-current');
  const message = find('#listen-message');
  const clear = find('#listen-clear');
  const storage = new AstraBrowserMemory(() => localStorage, 'astraJLPT:web:v1:');
  const key = 'listening:' + root.dataset.unit;
  const {remember} = storage.preferences();
  const saved = remember && storage.read(key) || {};
  const fields = all('.listen-choices');
  const checks = all('.listen-check');
  const results = all('.listen-result');
  let revealed = false;
  let item, line, stopAt = Infinity, pending = null, frame, lastSave = 0;
  const start = node => Number(node.dataset.start ?? node.dataset.cue) / 1000;
  const end = node => Number(node.dataset.stop ?? node.dataset.end) / 1000;
  const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  const positions = items.map(start);
  const cueTimes = lines.map(start);
  const byTime = (nodes, times, time) => {
    let lo = 0, hi = nodes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= time) lo = mid + 1;
      else hi = mid;
    }
    return nodes[Math.max(0, lo - 1)];
  };
  seek.max = String(end(items.at(-1)));
  let position = Number.isFinite(saved.position) && saved.position >= 0 && saved.position <= Number(seek.max)
    ? saved.position : 0;
  if ([...speed.options].some(option => option.value === saved.speed)) speed.value = saved.speed;
  continuous.checked = saved.continuous === true;
  for (const choice of choices) choice.checked = saved.answers?.[choice.name] === choice.value;

  function progress() {
    const count = choices.filter(c => c.checked).length;
    find('#listen-count').textContent = count + ' / ' + fields.length + ' answered';
    clear.disabled = count === 0;
    if (!checks.length) return;
    // The written reader sets this for auto-grade, exam mode and "Grade now".
    const hidden = document.body.dataset.gradesHidden === 'true';
    if (!hidden || !count) revealed = false;
    const checking = !hidden || revealed;
    const showKey = revealed || document.querySelector('[name="auto-spoil"][value="yes"]')?.checked;
    let correct = 0, graded = 0;
    for (const field of fields) {
      const choice = field.querySelector('input:checked');
      const answer = field.dataset.answer;
      const feedback = field.querySelector('.listen-feedback');
      const marked = checking && choice && answer;
      const right = marked && choice.value === answer;
      field.classList.toggle('listen-right', Boolean(right));
      field.classList.toggle('listen-wrong', Boolean(marked && !right));
      feedback.hidden = !checking || !choice;
      feedback.textContent = feedback.hidden ? '' : !answer ? 'Ungraded' :
        right ? 'Correct' : showKey ? 'Incorrect · Answer ' + answer : 'Incorrect · Try again';
      if (marked) graded++;
      if (right) correct++;
    }
    for (const button of checks) {
      button.hidden = !hidden;
      button.disabled = count === 0;
      button.setAttribute('aria-pressed', String(revealed));
      button.textContent = revealed ? 'Hide listening results' : 'Check listening answers';
    }
    for (const result of results) {
      result.textContent = checking && count ? correct + ' / ' + graded + ' correct' +
        (count > graded ? ' · ' + (count - graded) + ' ungraded' : '') : '';
    }
  }
  function save() {
    lastSave = Date.now();
    const answers = Object.fromEntries(choices.filter(c => c.checked).map(c => [c.name, c.value]));
    if (document.getElementById('remember')?.checked) {
      storage.savePaper(key, {position, speed: speed.value, continuous: continuous.checked, answers}, storage.preferences().epoch);
    }
  }
  function show(time) {
    position = time;
    seek.value = String(time);
    find('#listen-time').textContent = clock(time);
    seek.setAttribute('aria-valuetext', clock(time));
    const next = byTime(items, positions, time);
    if (item !== next) {
      item?.removeAttribute('aria-current');
      item = next;
      item.setAttribute('aria-current', 'true');
      current.textContent = item.dataset.label;
      current.setAttribute('href', '#' + item.id);
      for (const link of all('.listen-nav a')) {
        if (item.id.startsWith(link.hash.slice(1) + '-')) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    }
    const cue = byTime(lines, cueTimes, time);
    const active = time >= start(cue) && time < end(cue) ? cue : null;
    if (line !== active) {
      line?.removeAttribute('aria-current');
      line = active;
      line?.setAttribute('aria-current', 'true');
    }
  }
  function showDuration() {
    if (Number.isFinite(audio.duration)) seek.max = String(audio.duration);
    find('#listen-duration').textContent = clock(Number(seek.max));
  }
  function sync() {
    if (pending !== null || audio.seeking || !audio.readyState) return;
    if (audio.currentTime >= stopAt) {
      const stop = stopAt;
      stopAt = Infinity;
      audio.pause();
      show(stop);
      return;
    }
    if (audio.paused) return;
    show(audio.currentTime);
    if (!audio.paused && Date.now() - lastSave > 5000) save();
  }
  function tick() {
    sync();
    if (!audio.paused) frame = requestAnimationFrame(tick);
  }
  function failed() {
    pending = null;
    message.textContent = 'Unable to play the remote recording. Retry or use Open audio above.';
    toggle.textContent = '▶ Retry';
  }
  function play(time, limit) {
    message.textContent = '';
    if (!audio.hasAttribute('src') || audio.error) {
      audio.src = find('#listen-source').href;
    }
    stopAt = limit;
    show(time);
    // Safari may not accept a seek until the remote MP4 metadata has arrived.
    pending = time;
    if (audio.readyState) {
      audio.currentTime = time;
      pending = null;
    }
    audio.playbackRate = Number(speed.value);
    audio.play().catch(error => {
      if (error.name !== 'AbortError') failed();
    });
  }
  function playItem(target) {
    play(start(target), continuous.checked ? Infinity : end(target));
  }
  audio.addEventListener('loadedmetadata', () => {
    showDuration();
    if (pending !== null) {
      audio.currentTime = pending;
      pending = null;
    }
    audio.playbackRate = Number(speed.value);
  });
  audio.addEventListener('play', () => { toggle.textContent = 'Ⅱ Pause'; });
  audio.addEventListener('waiting', () => { message.textContent = 'Loading audio…'; });
  audio.addEventListener('playing', () => {
    message.textContent = '';
    cancelAnimationFrame(frame);
    tick();
  });
  audio.addEventListener('timeupdate', sync);
  audio.addEventListener('pause', () => {
    cancelAnimationFrame(frame);
    if (!audio.error) {
      toggle.textContent = '▶ Play';
      message.textContent = '';
    }
    save();
  });
  audio.addEventListener('error', failed);
  toggle.addEventListener('click', () => {
    if (!audio.paused) return audio.pause();
    if (position >= Number(seek.max) - 0.05) return playItem(items[0]);
    if (!continuous.checked && position >= end(item) - 0.05) return playItem(item);
    play(position, continuous.checked ? Infinity : end(item));
  });
  replay.addEventListener('click', () => playItem(item));
  seek.addEventListener('input', () => {
    show(Number(seek.value));
    stopAt = continuous.checked ? Infinity : end(item);
    if (audio.readyState) audio.currentTime = position;
    else if (pending !== null) pending = position;
  });
  seek.addEventListener('change', save);
  speed.addEventListener('change', () => {
    audio.playbackRate = Number(speed.value);
    save();
  });
  continuous.addEventListener('change', () => {
    stopAt = continuous.checked ? Infinity : end(item);
    save();
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.matches('.listen-play')) playItem(button.closest('article'));
    if (button?.matches('[data-cue]')) play(start(button), end(button));
  });
  root.addEventListener('change', event => {
    if (event.target.matches('input[type=radio]')) {
      progress();
      save();
    }
  });
  new MutationObserver(progress).observe(document.body, {
    attributeFilter: ['data-grades-hidden', 'data-auto-spoil']
  });
  for (const button of checks) {
    button.addEventListener('click', () => {
      revealed = !revealed;
      progress();
    });
  }
  clear.addEventListener('click', () => {
    if (!confirm('Clear listening answers for this exam?')) return;
    for (const choice of choices) choice.checked = false;
    progress();
    save();
  });
  window.addEventListener('pagehide', () => {
    if (!audio.paused) audio.pause();
    if (audio.hasAttribute('src')) save();
  });
  banner?.querySelector('.section-nav').addEventListener('click', event => {
    if (event.target.closest('a') && event.target.closest('a') !== subject) audio.pause();
  });

  player.hidden = clear.hidden = false;
  for (const button of all('.listen-play')) button.hidden = false;
  const measure = () => {
    root.style.setProperty('--listen-top', (banner?.offsetHeight || 0) + 'px');
    root.style.setProperty('--listen-controls', player.offsetHeight + 'px');
  };
  const resize = new ResizeObserver(measure);
  if (banner) resize.observe(banner);
  resize.observe(player);
  measure();
  if (subject) new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) subject.setAttribute('aria-current', 'location');
    else subject.removeAttribute('aria-current');
  }).observe(root);
  show(position);
  showDuration();
  progress();
});
