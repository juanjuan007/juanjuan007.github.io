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
  const COLORS = ['gray', 'brown', 'green', 'cyan', 'blue', 'yellow', 'orange', 'red'];

  const config = window.ATCODER_CONFIG;
  const HISTORY_KEY = 'atcoder-history-' + config.user;
  const CUSTOM_KEY = 'atcoder-custom-contests';

  const $ = (id) => document.getElementById(id);
  const contests = new Map();   // contest id -> { id, title, start, problems }
  const notes = new Map();      // problem id -> 題解筆記的網址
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

  // 檔名或標題裡的 ABC / ARC / AGC、場次和題號，例如「Atcoder-ABC-222F.md」「ATCODER - ABC - 222 (F)」；
  // 一篇寫好幾題時題號可以連著寫，例如「Atcoder-ABC-222ABCD.md」
  function problemsInName(name) {
    const found = name.match(/(ABC|ARC|AGC)[\s\-_]*(\d{1,3})[\s\-_(（]*(Ex|[A-H](?:[\s,、\/&+]*[A-H])*)(?![a-z])/i);
    if (!found) return [];
    const contest = contests.get(found[1].toLowerCase() + found[2].padStart(3, '0'));
    if (!contest) return [];
    const columns = /^ex$/i.test(found[3]) ? ['H'] : found[3].toUpperCase().match(/[A-H]/g);
    return contest.problems.filter((p) => columns.includes(columnOf(p.index))).map((p) => p.id);
  }

  // 其他比賽用「Atcoder-比賽 ID-題號」，例如「Atcoder-DP-A.md」「Atcoder-aalc001-A.md」
  function problemsInFile(file) {
    const [, id = '', index = ''] = file.replace(/\.\w+$/, '').toLowerCase().split('-').map((part) => part.trim());
    const contest = contests.get(id);
    if (!contest) return [];
    return contest.problems.filter((p) => p.index.toLowerCase() === index).map((p) => p.id);
  }

  function buildNotes() {
    config.notes.forEach((note) => {
      const linked = note.links.map((text) => text.match(/^\w*/)[0]);
      const ids = [
        problemsInName(note.file), problemsInFile(note.file), problemsInName(note.title), linked
      ].find((list) => list.length) || [];
      ids.forEach((id) => notes.set(id, note.url));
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
  const colorOf = (value) => COLORS[Math.min(Math.floor(value / 400), COLORS.length - 1)];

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
    circle.title = 'Difficulty ' + difficulty;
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
    if (notes.has(p.id)) block.appendChild(link(notes.get(p.id), '(Editorial)', 'editorial'));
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
      th.appendChild(link(ATCODER + c.id, c.id.toUpperCase(), 'contest'));
      if (c.problems.every((p) => isSolved(p.id))) th.className = 'ac';
      columns.forEach((col) => {
        const list = c.problems.filter((p) => columnOf(p.index) === col);
        const td = tr.appendChild(mark(element('td'), list));
        list.forEach((p) => td.appendChild(problemBlock(p, false)));
      });
    });
    return [headerRow(['Contest', ...columns]), body];
  }

  function customTable(tab) {
    const body = element('tbody');
    problemsOf(tab.items).forEach((p) => {
      const tr = body.appendChild(element('tr'));
      tr.appendChild(mark(element('td'), [p])).appendChild(problemBlock(p, true));
    });
    return [headerRow(['Problem']), body];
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

    $('table').replaceChildren(...(tab.items ? customTable(tab) : seriesTable(tab.key)));
    $('sync').hidden = tab.local === undefined;
    $('remove').hidden = !tab.items;
  }

  /* ---------- 自訂 contest ---------- */

  // 送出後先存在這個瀏覽器，等 repo 更新、網站重新部署後就改用 repo 的版本
  function pendingContests() {
    const published = new Set(config.contests.map((c) => JSON.stringify([c.title, c.items])));
    return readStorage(CUSTOM_KEY, []).filter((c) => !published.has(JSON.stringify([c.title, c.items])));
  }

  // 靜態網站不能直接寫入 repo，所以開一個填好內容的 GitHub issue，
  // 由 .github/workflows/atcoder-contest-issue.yml 更新 _data/atcoder_contests.json
  function openIssue(action, contest) {
    const request = { action: action, title: contest.title, items: contest.items };
    const title = '[AtCoder] ' + (action === 'add' ? 'Add ' : 'Remove ') + contest.title;
    const body = 'Just press "Submit new issue". This issue closes itself once the site is updated.\n\n```json\n' + JSON.stringify(request) + '\n```';
    window.open('https://github.com/' + config.repo + '/issues/new?title=' + encodeURIComponent(title) +
      '&body=' + encodeURIComponent(body), '_blank', 'noopener');
    $('message').textContent = 'Press "Submit new issue" on the GitHub page that opened. All devices update in a minute or two.';
  }

  function buildTabs() {
    const pending = pendingContests();
    writeStorage(CUSTOM_KEY, pending);   // 已發布的不再留在瀏覽器，之後移除時才不會又出現
    tabs = [
      ...Object.keys(SERIES).map((key) => ({ key: key, title: key })),
      ...config.contests.map((c, i) => ({ key: 'repo-' + i, title: c.title, items: c.items })),
      ...pending.map((c, i) => (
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
    const title = $('add-title').value.trim().replace(/\s+/g, ' ');
    const items = [...new Set($('add-items').value.split(/\s+/).filter(Boolean).map(parseItem))];
    const unknown = items.filter((id) => !contests.has(id) && !problems.has(id));
    if (!title || !items.length || unknown.length) {
      $('message').textContent = unknown.length
        ? 'Not found: ' + unknown.join(', ') : 'Enter a name and at least one contest or problem.';
      return;
    }
    const contest = { title: title, items: items };
    const saved = pendingContests().filter((c) => c.title !== title);
    saved.push(contest);
    writeStorage(CUSTOM_KEY, saved);
    event.target.reset();
    openIssue('add', contest);
    buildTabs();
    current = tabs[tabs.length - 1].key;
    renderTable();
  }

  function syncContest() {
    openIssue('add', tabs.find((t) => t.key === current));
  }

  function removeContest() {
    const tab = tabs.find((t) => t.key === current);
    if (tab.local === undefined) {
      openIssue('remove', tab);
      return;
    }
    const saved = pendingContests();
    saved.splice(tab.local, 1);
    writeStorage(CUSTOM_KEY, saved);
    $('message').textContent = 'Removed ' + tab.title;
    buildTabs();
    current = 'ABC';
    renderTable();
  }

  /* ---------- 個人介面 ---------- */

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

    const chart = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'rating-graph', role: 'group', 'aria-label': 'Rating graph' });
    COLORS.forEach((color, i) => {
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
        element('span', '', dateOf(r.time) + ' · Rank ' + r.place + ' · ' + (change >= 0 ? '+' : '') + change));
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
    const results = profile ? profile.results : [];
    const rating = results.length ? results[results.length - 1].rating : null;
    const ratingText = (value) => element('strong', 'diff-' + colorOf(value), String(value));

    const heading = element('h2', 'profile-name');
    heading.appendChild(link('https://atcoder.jp/users/' + config.user, config.user,
      'diff-' + (rating === null ? 'none' : colorOf(rating))));

    const rows = [];
    if (rating !== null) {
      if (profile.rank) rows.push(['Rank', profile.rank + (profile.top ? ' (Top ' + profile.top + ')' : '')]);
      rows.push(
        ['Rating', ratingText(rating)],
        ['Highest Rating', ratingText(Math.max(...results.map((r) => r.rating)))],
        ['Rated Matches', String(results.length)],
        ['Last Rated Match', dateOf(results[results.length - 1].time)]);
    }
    rows.push(['Accepted', String(solved.length)]);

    const status = element('div', 'contest-status');
    status.appendChild(profileTable(rows));
    if (results.length) status.appendChild(ratingGraph(results));

    $('view-me').replaceChildren(heading, status);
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
      buildNotes();
    } catch (err) {
      console.error(err);
      $('status').textContent = 'Failed to load the problem data. Please refresh later.';
      return;
    }

    $('status').textContent = historyFailed ? 'Failed to update the AC records, so they may be out of date. Please refresh later.' : '';
    buildTabs();
    $('add-form').addEventListener('submit', addContest);
    $('sync').addEventListener('click', syncContest);
    $('remove').addEventListener('click', removeContest);
    window.addEventListener('hashchange', route);
    route();
  }

  start();
})();
