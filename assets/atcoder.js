(function () {
  'use strict';

  const RESOURCES = 'https://kenkoooo.com/atcoder/resources/';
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
  const problems = new Map();   // problem id -> { id, name, contest, index }
  let models = {};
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

  function buildContests(contestList, problemList, pairs) {
    const names = new Map(problemList.map((p) => [p.id, p.name]));
    contestList.forEach((c) => {
      contests.set(c.id, { id: c.id, title: c.title, start: c.start_epoch_second, problems: [] });
    });
    pairs.forEach((p) => {
      const contest = contests.get(p.contest_id);
      if (!contest) return;
      contest.problems.push({
        id: p.problem_id,
        name: names.get(p.problem_id) || p.problem_id,
        contest: p.contest_id,
        index: p.problem_index
      });
    });
    contests.forEach((c) => {
      c.problems.sort((a, b) => a.index.localeCompare(b.index, 'en', { numeric: true }));
    });
    problemList.forEach((p) => {
      problems.set(p.id, { id: p.id, name: p.name, contest: p.contest_id, index: p.problem_index });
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
    const d = models[id] && models[id].difficulty;
    if (typeof d !== 'number') return null;
    return Math.round(d >= 400 ? d : 400 / Math.exp(1 - d / 400));
  }

  const colorIndex = (difficulty) => Math.min(Math.floor(difficulty / 400), COLORS.length - 1);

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

  function problemBlock(p, withIndex) {
    const task = ATCODER + p.contest + '/tasks/' + p.id;
    const difficulty = difficultyOf(p.id);
    const block = element('div', 'problem');
    const name = link(task, (withIndex ? p.index + '. ' : '') + p.name,
      'diff-' + (difficulty === null ? 'none' : COLORS[colorIndex(difficulty)][0]));
    name.title = difficulty === null ? '難度未知' : '難度 ' + difficulty;
    block.appendChild(name);

    const extra = block.appendChild(element('span', 'extra'));
    extra.appendChild(link(task + '/editorial', '題解'));
    if (notes.has(p.id)) extra.appendChild(link(notes.get(p.id), '我的筆記'));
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

  const matches = (text, query) => text.toLowerCase().includes(query);

  function seriesTable(series, query) {
    const rows = contestsOf(series).filter((c) => matches(c.id + ' ' + c.title, query) ||
      c.problems.some((p) => matches(p.name, query)));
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

  function customTable(tab, query) {
    const shown = problemsOf(tab.items).filter((p) => matches(p.id + ' ' + p.name, query));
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

    const query = $('search').value.trim().toLowerCase();
    const result = tab.items ? customTable(tab, query) : seriesTable(tab.key, query);
    $('table').replaceChildren(...result.nodes);
    $('table').hidden = !result.shown.length;
    $('count').textContent = result.shown.length
      ? 'AC ' + result.shown.filter((p) => isSolved(p.id)).length + ' / ' + result.shown.length + ' 題'
      : '找不到符合的比賽或題目';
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

  function renderMe() {
    const solved = Object.keys(history).filter(isSolved);
    const streak = streaks(solved.map((id) => history[id]));

    const heading = element('p', 'profile');
    heading.append(
      link('https://atcoder.jp/users/' + config.user, config.user, 'user'),
      link('https://atcoder.jp/users/' + config.user + '/history', '比賽紀錄'),
      link('https://kenkoooo.com/atcoder/#/user/' + config.user, 'AtCoder Problems'));

    const tiles = element('div', 'tiles');
    [['AC 題數', solved.length], ['目前連續天數', streak.current], ['最長連續天數', streak.longest]]
      .forEach(([label, value]) => {
        const tile = tiles.appendChild(element('div', 'tile'));
        tile.append(element('strong', '', String(value)), element('span', '', label));
      });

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
          element('time', '', new Date(history[id] * 1000).toLocaleDateString('zh-TW')),
          problemBlock(problems.get(id), false));
      });
    const empty = element('p', 'note', '還沒有 AC 紀錄');
    grid.appendChild(panel('最近 AC', [recent.children.length ? recent : empty]));

    $('view-me').replaceChildren(heading, tiles, grid);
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
      const [contestList, problemList, pairs, modelMap, results] = await Promise.all([
        fetchJson(RESOURCES + 'contests.json'),
        fetchJson(RESOURCES + 'problems.json'),
        fetchJson(RESOURCES + 'contest-problem.json'),
        // 難度只影響顏色，抓不到時仍顯示列表
        fetchJson(RESOURCES + 'problem-models.json').catch(() => ({})),
        loadHistory().catch((err) => {
          console.error(err);
          historyFailed = true;
          return readStorage(HISTORY_KEY, { results: {} }).results;
        })
      ]);
      models = modelMap;
      history = results;
      buildContests(contestList, problemList, pairs);
    } catch (err) {
      console.error(err);
      $('status').textContent = '題目資料載入失敗，請稍後重新整理，或直接到 AtCoder Problems 查看。';
      return;
    }

    $('status').textContent = historyFailed ? 'AC 紀錄更新失敗，目前顯示的可能不是最新的，請稍後重新整理。' : '';
    buildTabs();
    $('search').addEventListener('input', renderTable);
    $('add-form').addEventListener('submit', addContest);
    $('remove').addEventListener('click', removeContest);
    window.addEventListener('hashchange', route);
    route();
  }

  start();
})();
