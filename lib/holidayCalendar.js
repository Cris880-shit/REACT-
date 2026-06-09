const fs = require('fs');
const path = require('path');
const https = require('https');
const dayjs = require('dayjs');

const ARCHIVE_PATH = path.join(__dirname, '..', 'data', 'holidays_archive.json');

const ensureHolidayCalendarsTable = (db) => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS holiday_calendars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER NOT NULL,
      date TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK(type IN ('holiday', 'holiday_vacation', 'workday')),
      name TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_holiday_calendars_year ON holiday_calendars(year);
    CREATE INDEX IF NOT EXISTS idx_holiday_calendars_date ON holiday_calendars(date);
  `);
};

const normalizeDateKey = (key, year) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
  if (/^\d{2}-\d{2}$/.test(key)) return `${year}-${key}`;
  return null;
};

const stripHolidaySuffix = (name) => String(name || '').replace(/假期$/, '').trim() || '假期';

/** 将 timor.tech 年度数据解析为 holiday_calendars 行 */
const parseTimorHolidayPayload = (year, holidayMap) => {
  const entries = Object.entries(holidayMap || {})
    .map(([key, value]) => ({
      date: normalizeDateKey(key, year),
      holiday: Boolean(value?.holiday),
      name: value?.name ? stripHolidaySuffix(value.name) : '',
    }))
    .filter((item) => item.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  const rows = [];
  const offDays = entries.filter((item) => item.holiday);
  const groups = [];
  let group = [];

  offDays.forEach((item) => {
    if (!group.length) {
      group.push(item);
      return;
    }
    const prev = dayjs(group[group.length - 1].date);
    const cur = dayjs(item.date);
    if (cur.diff(prev, 'day') === 1) group.push(item);
    else {
      groups.push(group);
      group = [item];
    }
  });
  if (group.length) groups.push(group);

  groups.forEach((chunk) => {
    const named = chunk.find((item) => item.name);
    const festivalName = named?.name || '法定假日';
    const anchorIndex = chunk.findIndex((item) => item.name === festivalName);
    const anchor = anchorIndex >= 0 ? anchorIndex : 0;
    chunk.forEach((item, index) => {
      rows.push({
        year,
        date: item.date,
        type: index === anchor ? 'holiday' : 'holiday_vacation',
        name: festivalName,
      });
    });
  });

  entries
    .filter((item) => !item.holiday)
    .forEach((item) => {
      const weekday = dayjs(item.date).day();
      if (weekday === 0 || weekday === 6) {
        rows.push({ year, date: item.date, type: 'workday', name: '补班' });
      }
    });

  return rows;
};

const loadArchivePayload = () => {
  if (!fs.existsSync(ARCHIVE_PATH)) return {};
  try {
    const raw = fs.readFileSync(ARCHIVE_PATH, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    console.error('读取 holidays_archive.json 失败:', error.message);
    return {};
  }
};

const fetchTimorHolidayYear = (year) =>
  new Promise((resolve, reject) => {
    const url = `https://timor.tech/api/holiday/year/${year}`;
    const req = https.get(url, { timeout: 8000 }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          if (json.code !== 0 || !json.holiday) {
            reject(new Error(json.message || 'timor API 返回异常'));
            return;
          }
          resolve(json.holiday);
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('timor API 请求超时'));
    });
    req.on('error', reject);
  });

const insertHolidayRows = (db, rows) => {
  const insert = db.prepare(`
    INSERT INTO holiday_calendars (year, date, type, name)
    VALUES (@year, @date, @type, @name)
    ON CONFLICT(date) DO UPDATE SET
      year = excluded.year,
      type = excluded.type,
      name = excluded.name
  `);
  const tx = db.transaction((list) => {
    list.forEach((row) => insert.run(row));
  });
  tx(rows);
};

const countHolidayRowsByYear = (db, year) =>
  db.prepare('SELECT COUNT(*) AS count FROM holiday_calendars WHERE year = ?').get(year)?.count || 0;

const syncHolidayYearFromArchive = (db, year) => {
  const archive = loadArchivePayload();
  const list = archive[String(year)];
  if (!Array.isArray(list) || !list.length) {
    throw new Error(`本地 holidays_archive.json 未包含 ${year} 年数据`);
  }
  const rows = list.map((item) => ({
    year,
    date: item.date,
    type: item.type,
    name: item.name || '',
  }));
  db.prepare('DELETE FROM holiday_calendars WHERE year = ?').run(year);
  insertHolidayRows(db, rows);
  return { source: 'archive', count: rows.length };
};

const syncHolidayYearFromTimor = async (db, year) => {
  const payload = await fetchTimorHolidayYear(year);
  const rows = parseTimorHolidayPayload(year, payload);
  if (!rows.length) throw new Error(`timor API 未返回 ${year} 年有效数据`);
  db.prepare('DELETE FROM holiday_calendars WHERE year = ?').run(year);
  insertHolidayRows(db, rows);
  return { source: 'timor', count: rows.length };
};

/** 某年无数据时：优先 timor → archive；均失败则降级公历（不抛错） */
const ensureHolidayYearSynced = async (db, year) => {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) {
    return { synced: false, year: y, count: 0, fallback: 'solar', invalid: true };
  }
  if (countHolidayRowsByYear(db, y) > 0) {
    return { synced: false, year: y, count: countHolidayRowsByYear(db, y), fallback: null };
  }

  try {
    const result = await syncHolidayYearFromTimor(db, y);
    return { synced: true, year: y, fallback: null, ...result };
  } catch (timorError) {
    console.warn(`[holiday] timor 同步 ${y} 失败，尝试本地 archive:`, timorError.message);
    try {
      const result = syncHolidayYearFromArchive(db, y);
      return { synced: true, year: y, fallback: null, ...result };
    } catch (archiveError) {
      console.warn(`[holiday] ${y} 年无历法配置，降级为公历标准历法:`, archiveError.message);
      return { synced: false, year: y, count: 0, fallback: 'solar', source: null };
    }
  }
};

const forceSyncHolidayYear = async (db, year, preferredSource = 'auto') => {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) {
    throw new Error('无效年份');
  }
  if (preferredSource === 'archive') {
    return syncHolidayYearFromArchive(db, y);
  }
  if (preferredSource === 'timor') {
    return syncHolidayYearFromTimor(db, y);
  }
  try {
    return await syncHolidayYearFromTimor(db, y);
  } catch (error) {
    console.warn(`[holiday] 强制同步 ${y} timor 失败:`, error.message);
    return syncHolidayYearFromArchive(db, y);
  }
};

const getHolidayRuleByDate = (db, dateString) => {
  const date = dayjs(dateString).format('YYYY-MM-DD');
  if (!dayjs(date).isValid()) return null;
  return db.prepare('SELECT year, date, type, name FROM holiday_calendars WHERE date = ?').get(date) || null;
};

const checkIsWorkDay = (db, dateString) => {
  const date = dayjs(dateString).format('YYYY-MM-DD');
  if (!dayjs(date).isValid()) return false;

  const rule = getHolidayRuleByDate(db, date);
  if (rule) {
    if (rule.type === 'workday') return true;
    if (rule.type === 'holiday' || rule.type === 'holiday_vacation') return false;
  }

  const weekday = dayjs(date).day();
  return weekday !== 0 && weekday !== 6;
};

const getCalendarDisplayLabel = (db, dateString) => {
  const date = dayjs(dateString).format('YYYY-MM-DD');
  const rule = getHolidayRuleByDate(db, date);
  if (rule) {
    if (rule.type === 'holiday') return rule.name || '法定假日';
    if (rule.type === 'holiday_vacation') {
      const base = stripHolidaySuffix(rule.name || '法定假日');
      return `${base}假期`;
    }
    if (rule.type === 'workday') return '补班';
  }
  if (!checkIsWorkDay(db, date)) {
    const weekday = dayjs(date).day();
    if (weekday === 0 || weekday === 6) return '双休';
  }
  return '工作日';
};

const buildYearRulesMap = (db, year) => {
  const rows = db
    .prepare('SELECT date, type, name FROM holiday_calendars WHERE year = ? ORDER BY date ASC')
    .all(year);
  const rules = {};
  rows.forEach((row) => {
    rules[row.date] = { type: row.type, name: row.name };
  });
  return rules;
};

const buildWorkdayMap = (db, fromDate, toDate) => {
  const map = {};
  let cursor = dayjs(fromDate);
  const end = dayjs(toDate);
  while (cursor.isBefore(end) || cursor.isSame(end, 'day')) {
    const key = cursor.format('YYYY-MM-DD');
    const rule = getHolidayRuleByDate(db, key);
    const isWorkDay = checkIsWorkDay(db, key);
    map[key] = {
      isWorkDay,
      displayStatus: isWorkDay ? null : '放假',
      label: getCalendarDisplayLabel(db, key),
      ruleType: rule?.type || null,
      ruleName: rule?.name || null,
    };
    cursor = cursor.add(1, 'day');
  }
  return map;
};

const bootstrapHolidayCalendars = async (db, years = []) => {
  const currentYear = dayjs().year();
  const targetYears = years.length ? years : [currentYear - 1, currentYear];
  const unique = [...new Set(targetYears)];
  const results = [];
  for (const year of unique) {
    try {
      const result = await ensureHolidayYearSynced(db, year);
      results.push(result);
    } catch (error) {
      console.error(`[holiday] 初始化 ${year} 年失败:`, error.message);
    }
  }
  return results;
};

module.exports = {
  ARCHIVE_PATH,
  ensureHolidayCalendarsTable,
  ensureHolidayYearSynced,
  forceSyncHolidayYear,
  getHolidayRuleByDate,
  checkIsWorkDay,
  getCalendarDisplayLabel,
  buildYearRulesMap,
  buildWorkdayMap,
  bootstrapHolidayCalendars,
  parseTimorHolidayPayload,
};
