(function () {
  'use strict';

  // 由 .github/workflows/update-atcoder-data.yml 每天更新
  const DATA = '/assets/atcoder-data.json';
  const PROFILE = '/assets/atcoder-profile.json';
  const SUBMISSIONS = 'https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions';
  const ATCODER = 'https://atcoder.jp/contests/';
  const PAGE_SIZE = 500;
  const DAY = 86400;

  const SERIES = { ABC: /^abc\d+$/, ARC: /^arc\d+$/, AGC: /^agc\d+$/ };
  const COLORS = [
    ['gray', '灰'], ['brown', '茶'], ['green', '綠'], ['cyan', '水'],
    ['blue', '藍'], ['yellow', '黃'], ['orange', '橙'], ['red', '紅']
  ];

  const config = window.ATCODER_CONFIG;
  const HISTORY_KEY = 'atcoder-history-' + config.user;
  const CUSTOM_KEY = 'atcoder-custom-contests';
  const notes = new Map(config.notes);

  const $ = (id) => document.getElementById(id);
  const contests = new Map();   // contest id -> { id, title, start, problems }
  const problems = new Map();   // problem id -> { id, name, contest, index, difficulty }
  let profile = null;           // AtCoder 個人頁的 rating 資料，抓不到時是 null
  let history = {};             // problem id -> 第一次 AC 的時間，0 表示交過但沒 AC
  let tabs = [];
  let current = 'ABC';

  /* ---------- 工具 ---------- */

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function link(href, text, className) {
    const a = element('a', className, text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  function readStorage(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function fetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + ': HTTP ' + res.status);
    return res.json();
  }

  /* ---------- 資料 ---------- */

  function buildContests(data) {
    data.problems.forEach(([id, name, contest, index, difficulty]) => {
      problems.set(id, { id: id, name: name, contest: contest, index: index, difficulty: difficulty });
    });
    data.contests.forEach(([id, title, start, list]) => {
      contests.set(id, {
        id: id,
        title: title,
        start: start,
        problems: list
          .map(([problem, index]) => (
            { id: problem, name: (problems.get(problem) || { name: problem }).name, contest: id, index: index }))
          .sort((a, b) => a.index.localeCompare(b.index, 'en', { numeric: true }))
      });
    });
  }

  // 只抓上次之後的新提交；往回多抓兩天，補上當時還在評測或較晚收錄的
  async function loadHistory() {
    const cache = readStorage(HISTORY_KEY, { last: 0, results: {} });
    const results = cache.results;
    let from = Math.max(0, cache.last - 2 * DAY);
    let last = cache.last;
    for (;;) {
      const page = await fetchJson(SUBMISSIONS + '?user=' + encodeURIComponent(config.user) +
        '&from_second=' + from);
      page.forEach((s) => {
        last = Math.max(last, s.epoch_second);
        if (s.result === 'AC') {
          const before = results[s.problem_id];
          results[s.problem_id] = before ? Math.min(before, s.epoch_second) : s.epoch_second;
        } else if (!(s.problem_id in results)) {
          results[s.problem_id] = 0;
        }
      });
      if (page.length < PAGE_SIZE) break;
      from = last + 1;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    writeStorage(HISTORY_KEY, { last: last, results: results });
    return results;
  }

  const isSolved = (id) => history[id] > 0;

  // 與 AtCoder Problems 相同，低於 400 的難度會修正為正數
  function difficultyOf(id) {
    const d = problems.has(id) ? problems.get(id).difficulty : null;
    if (typeof d !== 'number') return null;
    return Math.round(d >= 400 ? d : 400 / Math.exp(1 - d / 400));
  }

  // 難度和 rating 都是每 400 一個顏色
  const colorIndex = (value) => Math.min(Math.floor(value / 400), COLORS.length - 1);
  const colorOf = (value) => COLORS[colorIndex(value)][0];

  // ABC 的 Ex 就是第八題；F2 這類子題放在 F 欄
  const columnOf = (index) => (index === 'Ex' ? 'H' : index.charAt(0).toUpperCase());

  function contestsOf(series) {
    return [...contests.values()]
      .filter((c) => SERIES[series].test(c.id) && c.problems.length)
      .sort((a, b) => b.start - a.start);
  }

  function problemsOf(items) {
    const seen = new Set();
    return items
      .flatMap((id) => (contests.has(id) ? contests.get(id).problems : problems.get(id) || []))
      .filter((p) => !seen.has(p.id) && seen.add(p.id));
  }

  /* ---------- 題目列表 ---------- */

  // 和 AtCoder Problems 一樣，圓圈越滿代表越接近下一個顏色
  function difficultyCircle(difficulty) {
    const circle = element('span', 'circle circle-' + colorOf(difficulty));
    const filled = difficulty >= 3200 ? 100 : (difficulty % 400) / 4;
    circle.style.setProperty('--filled', filled + '%');
    circle.title = '難度 ' + difficulty;
    circle.setAttribute('role', 'img');
    circle.setAttribute('aria-label', circle.title);
    return circle;
  }

  function problemBlock(p, withIndex) {
    const difficulty = difficultyOf(p.id);
    const block = element('div', 'problem');
    if (difficulty !== null) block.appendChild(difficultyCircle(difficulty));
    block.appendChild(link(ATCODER + p.contest + '/tasks/' + p.id,
      (withIndex ? p.index + '. ' : '') + p.name,
      'diff-' + (difficulty === null ? 'none' : colorOf(difficulty))));
    if (notes.has(p.id)) block.appendChild(link(notes.get(p.id), '題解', 'editorial'));
    return block;
  }

  function mark(cell, list) {
    if (list.length && list.every((p) => isSolved(p.id))) cell.classList.add('ac');
    else if (list.some((p) => p.id in history)) cell.classList.add('tried');
    return cell;
  }

  function headerRow(labels) {
    const head = element('thead');
    const tr = head.appendChild(element('tr'));
    labels.forEach((label) => {
      tr.appendChild(element('th', '', label)).scope = 'col';
    });
    return head;
  }

  function seriesTable(series) {
    const rows = contestsOf(series);
    const columns = [...new Set(rows.flatMap((c) => c.problems.map((p) => columnOf(p.index))))].sort();
    const body = element('tbody');
    rows.forEach((c) => {
      const tr = body.appendChild(element('tr'));
      const th = tr.appendChild(element('th'));
      th.scope = 'row';
      const name = th.appendChild(link(ATCODER + c.id, c.id.toUpperCase(), 'contest'));
      name.title = c.title;
      if (c.problems.every((p) => isSolved(p.id))) th.className = 'ac';
      columns.forEach((col) => {
        const list = c.problems.filter((p) => columnOf(p.index) === col);
        const td = tr.appendChild(mark(element('td'), list));
        list.forEach((p) => td.appendChild(problemBlock(p, false)));
      });
    });
    return { shown: rows.flatMap((c) => c.problems), nodes: [headerRow(['Contest', ...columns]), body] };
  }

  function customTable(tab) {
    const shown = problemsOf(tab.items);
    const body = element('tbody');
    shown.forEach((p) => {
      const tr = body.appendChild(element('tr'));
      tr.appendChild(mark(element('td'), [p])).appendChild(problemBlock(p, true));
      const contest = contests.get(p.contest);
      tr.appendChild(element('td')).appendChild(
        link(ATCODER + p.contest, contest ? contest.title : p.contest, 'contest'));
    });
    return { shown: shown, nodes: [headerRow(['題目', '比賽']), body] };
  }

  function renderTable() {
    const tab = tabs.find((t) => t.key === current) || tabs[0];
    current = tab.key;
    $('tabs').replaceChildren(...tabs.map((t) => {
      const button = element('button', '', t.title);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(t === tab));
      button.addEventListener('click', () => {
        current = t.key;
        renderTable();
      });
      return button;
    }));

    const result = tab.items ? customTable(tab) : seriesTable(tab.key);
    $('table').replaceChildren(...result.nodes);
    $('count').textContent =
      'AC ' + result.shown.filter((p) => isSolved(p.id)).length + ' / ' + result.shown.length + ' 題';
    $('remove').hidden = tab.local === undefined;
  }

  /* ---------- 自訂 contest ---------- */

  function buildTabs() {
    tabs = [
      ...Object.keys(SERIES).map((key) => ({ key: key, title: key })),
      ...(config.contests || []).map((c, i) => ({ key: 'repo-' + i, title: c.title, items: c.items })),
      ...readStorage(CUSTOM_KEY, []).map((c, i) => (
        { key: 'local-' + i, title: c.title, items: c.items, local: i }))
    ];
  }

  // 接受網址或 ID，題目網址取題目 ID，比賽網址取比賽 ID
  function parseItem(line) {
    const task = line.match(/\/tasks\/([\w-]+)/);
    const contest = line.match(/\/contests\/([\w-]+)/);
    return task ? task[1] : contest ? contest[1] : line;
  }

  function addContest(event) {
    event.preventDefault();
    const title = $('add-title').value.trim();
    const items = $('add-items').value.split(/\s+/).filter(Boolean).map(parseItem);
    const unknown = items.filter((id) => !contests.has(id) && !problems.has(id));
    if (!title || !items.length || unknown.length) {
      $('add-message').textContent = unknown.length
        ? '找不到：' + unknown.join('、') : '請填名稱和至少一個比賽或題目';
      return;
    }
    const saved = readStorage(CUSTOM_KEY, []);
    saved.push({ title: title, items: items });
    if (!writeStorage(CUSTOM_KEY, saved)) {
      $('add-message').textContent = '這個瀏覽器不允許儲存，請改寫進 _data/atcoder.yml';
      return;
    }
    event.target.reset();
    $('add-message').textContent = '已加入 ' + title;
    buildTabs();
    current = 'local-' + (saved.length - 1);
    renderTable();
  }

  function removeContest() {
    const tab = tabs.find((t) => t.key === current);
    const saved = readStorage(CUSTOM_KEY, []);
    saved.splice(tab.local, 1);
    writeStorage(CUSTOM_KEY, saved);
    $('add-message').textContent = '已移除 ' + tab.title;
    buildTabs();
    current = 'ABC';
    renderTable();
  }

  /* ---------- 個人介面 ---------- */

  const dayOf = (epoch) => Math.floor((epoch + 9 * 3600) / DAY);   // AtCoder 以日本時間換日

  function streaks(times) {
    const days = [...new Set(times.map(dayOf))].sort((a, b) => a - b);
    let longest = 0;
    let run = 0;
    days.forEach((day, i) => {
      run = i && day === days[i - 1] + 1 ? run + 1 : 1;
      longest = Math.max(longest, run);
    });
    const today = dayOf(Date.now() / 1000);
    return { longest: longest, current: days.length && days[days.length - 1] >= today - 1 ? run : 0 };
  }

  function progressRow(label, list, className) {
    const done = list.filter((p) => isSolved(p.id)).length;
    const row = element('div', 'progress-row');
    row.appendChild(element('span', className, label));
    const bar = row.appendChild(element('progress'));
    bar.max = list.length || 1;
    bar.value = done;
    bar.setAttribute('aria-label', label);
    row.appendChild(element('span', 'number', done + ' / ' + list.length));
    return row;
  }

  function panel(title, children) {
    const box = element('section', 'panel');
    box.appendChild(element('h2', '', title));
    box.append(...children);
    return box;
  }

  function svg(tag, attributes, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attributes).forEach(([key, value]) => el.setAttribute(key, value));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  const dateOf = (epoch) => new Date(epoch * 1000).toLocaleDateString('zh-TW', { timeZone: 'Asia/Tokyo' });

  // 上方一條顯示選到的比賽，下方是依 rating 顏色分層的走勢圖
  function ratingGraph(results) {
    const W = 640, H = 360, LEFT = 44, RIGHT = 12, TOP = 12, BOTTOM = 28;
    const ratings = results.map((r) => r.rating);
    const low = Math.max(0, Math.min(...ratings) - 100);
    const high = Math.max(...ratings) + 200;
    const first = results[0].time - 7 * DAY;
    const last = results[results.length - 1].time + 7 * DAY;
    const x = (time) => LEFT + (time - first) / (last - first) * (W - LEFT - RIGHT);
    const y = (rating) => H - BOTTOM - (rating - low) / (high - low) * (H - TOP - BOTTOM);

    const chart = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'rating-graph', role: 'group', 'aria-label': 'Rating 走勢圖' });
    COLORS.forEach(([color], i) => {
      const from = Math.max(low, i * 400);
      const to = i === COLORS.length - 1 ? high : Math.min(high, (i + 1) * 400);
      if (from >= to) return;
      chart.appendChild(svg('rect', {
        x: LEFT, y: y(to), width: W - LEFT - RIGHT, height: y(from) - y(to), class: 'band band-' + color
      }));
    });
    for (let rating = Math.ceil(low / 400) * 400; rating <= high; rating += 400) {
      chart.appendChild(svg('line', { x1: LEFT, x2: W - RIGHT, y1: y(rating), y2: y(rating), class: 'grid' }));
      chart.appendChild(svg('text', { x: LEFT - 6, y: y(rating) + 4, 'text-anchor': 'end' }, rating));
    }
    for (let i = 0; i < 5; i++) {
      const time = first + (last - first) * (i + 0.5) / 5;
      const date = new Date(time * 1000);
      chart.appendChild(svg('text', { x: x(time), y: H - 8, 'text-anchor': 'middle' },
        date.getFullYear() + '/' + (date.getMonth() + 1)));
    }
    chart.appendChild(svg('polyline', {
      points: results.map((r) => x(r.time) + ',' + y(r.rating)).join(' '), class: 'line'
    }));

    const detail = element('div', 'rating-detail');
    const points = [];
    function select(i) {
      const r = results[i];
      const change = r.rating - r.before;
      const text = element('div');
      text.append(
        link(ATCODER + r.contest, r.name, 'contest'),
        element('span', '', dateOf(r.time) + '　第 ' + r.place + ' 名　' + (change >= 0 ? '+' : '') + change));
      detail.replaceChildren(element('strong', 'diff-' + colorOf(r.rating), String(r.rating)), text);
      points.forEach((point, j) => point.classList.toggle('selected', i === j));
    }
    results.forEach((r, i) => {
      const point = svg('circle', {
        cx: x(r.time), cy: y(r.rating), r: 5, class: 'point point-' + colorOf(r.rating),
        tabindex: 0, role: 'img', 'aria-label': dateOf(r.time) + ' ' + r.name + ' rating ' + r.rating
      });
      ['mouseenter', 'focus', 'click'].forEach((type) => point.addEventListener(type, () => select(i)));
      points.push(chart.appendChild(point));
    });
    select(results.length - 1);

    const box = element('div', 'rating');
    box.append(detail, chart);
    return box;
  }

  function profileTable(rows) {
    const table = element('table', 'profile-table');
    rows.forEach(([label, ...content]) => {
      const tr = table.appendChild(element('tr'));
      tr.appendChild(element('th', '', label)).scope = 'row';
      tr.appendChild(element('td')).append(...content);
    });
    return table;
  }

  function renderMe() {
    const solved = Object.keys(history).filter(isSolved);
    const streak = streaks(solved.map((id) => history[id]));
    const results = profile ? profile.results : [];
    const rating = results.length ? results[results.length - 1].rating : null;
    const ratingText = (value) => element('strong', 'diff-' + colorOf(value), String(value));

    const heading = element('h2', 'profile-name');
    heading.appendChild(link('https://atcoder.jp/users/' + config.user, config.user,
      'diff-' + (rating === null ? 'none' : colorOf(rating))));

    const rows = [];
    if (rating !== null) {
      if (profile.rank) rows.push(['Rank', profile.rank + (profile.top ? '（Top ' + profile.top + '）' : '')]);
      rows.push(
        ['Rating', ratingText(rating)],
        ['Highest Rating', ratingText(Math.max(...results.map((r) => r.rating)))],
        ['Rated Matches', String(results.length)],
        ['Last Rated Match', dateOf(results[results.length - 1].time)]);
    }
    rows.push(
      ['Accepted', solved.length + ' 題'],
      ['Streak', streak.current + ' 天（最長 ' + streak.longest + ' 天）']);

    const status = element('div', 'contest-status');
    status.appendChild(profileTable(rows));
    if (results.length) status.appendChild(ratingGraph(results));

    const grid = element('div', 'panels');
    const everything = [];
    Object.keys(SERIES).forEach((series) => {
      const list = contestsOf(series).flatMap((c) => c.problems);
      everything.push(...list);
      const columns = [...new Set(list.map((p) => columnOf(p.index)))].sort();
      grid.appendChild(panel(series, columns.map((col) => (
        progressRow(col, list.filter((p) => columnOf(p.index) === col))))));
    });

    // 同一題可能同時出現在 ABC 和 ARC，難度統計只算一次
    const unique = [...new Map(everything.map((p) => [p.id, p])).values()];
    grid.appendChild(panel('難度', COLORS.map(([color, label], i) => {
      const list = unique.filter((p) => {
        const d = difficultyOf(p.id);
        return d !== null && colorIndex(d) === i;
      });
      return progressRow(label, list, 'diff-' + color);
    })));

    const custom = tabs.filter((t) => t.items);
    if (custom.length) {
      grid.appendChild(panel('自訂 contest', custom.map((t) => progressRow(t.title, problemsOf(t.items)))));
    }

    const recent = element('ul', 'recent');
    solved.filter((id) => problems.has(id))
      .sort((a, b) => history[b] - history[a])
      .slice(0, 20)
      .forEach((id) => {
        const li = recent.appendChild(element('li'));
        li.append(
          element('time', '', dateOf(history[id])),
          problemBlock(problems.get(id), false));
      });
    const empty = element('p', 'note', '還沒有 AC 紀錄');
    grid.appendChild(panel('最近 AC', [recent.children.length ? recent : empty]));

    $('view-me').replaceChildren(heading, status, grid);
  }

  /* ---------- 啟動 ---------- */

  function route() {
    const me = location.hash === '#me';
    $('view-me').hidden = !me;
    $('view-table').hidden = me;
    [['nav-me', me], ['nav-table', !me]].forEach(([id, active]) => {
      if (active) $(id).setAttribute('aria-current', 'page');
      else $(id).removeAttribute('aria-current');
    });
    if (me) renderMe();
    else renderTable();
  }

  async function start() {
    let historyFailed = false;
    try {
      const [data, profileData, results] = await Promise.all([
        fetchJson(DATA),
        fetchJson(PROFILE).catch(() => null),
        loadHistory().catch((err) => {
          console.error(err);
          historyFailed = true;
          return readStorage(HISTORY_KEY, { results: {} }).results;
        })
      ]);
      profile = profileData;
      history = results;
      buildContests(data);
    } catch (err) {
      console.error(err);
      $('status').textContent = '題目資料載入失敗，請稍後重新整理，或直接到 AtCoder Problems 查看。';
      return;
    }

    $('status').textContent = historyFailed ? 'AC 紀錄更新失敗，目前顯示的可能不是最新的，請稍後重新整理。' : '';
    buildTabs();
    $('add-form').addEventListener('submit', addContest);
    $('remove').addEventListener('click', removeContest);
    window.addEventListener('hashchange', route);
    route();
  }

  start();
})();
