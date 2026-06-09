/**
 * 根据放假区间生成 holidays_archive.json（2025/2026）
 * 运行: node scripts/build-holidays-archive.cjs
 */
const fs = require('fs');
const path = require('path');
const dayjs = require('dayjs');

const expandBlocks = (year, blocks, workdays) => {
  const rows = [];
  blocks.forEach((block) => {
    let cursor = dayjs(block.from);
    const end = dayjs(block.to);
    while (cursor.isBefore(end) || cursor.isSame(end, 'day')) {
      const date = cursor.format('YYYY-MM-DD');
      rows.push({
        date,
        type: date === block.anchor ? 'holiday' : 'holiday_vacation',
        name: block.name,
      });
      cursor = cursor.add(1, 'day');
    }
  });
  workdays.forEach((date) => {
    rows.push({ date, type: 'workday', name: '补班' });
  });
  return rows;
};

const archive = {
  '2026': expandBlocks(
    2026,
    [
      { from: '2026-01-01', to: '2026-01-03', anchor: '2026-01-01', name: '元旦' },
      { from: '2026-02-15', to: '2026-02-23', anchor: '2026-02-17', name: '春节' },
      { from: '2026-04-04', to: '2026-04-06', anchor: '2026-04-04', name: '清明节' },
      { from: '2026-05-01', to: '2026-05-05', anchor: '2026-05-01', name: '劳动节' },
      { from: '2026-06-19', to: '2026-06-21', anchor: '2026-06-20', name: '端午节' },
      { from: '2026-09-25', to: '2026-09-27', anchor: '2026-09-26', name: '中秋节' },
      { from: '2026-10-01', to: '2026-10-07', anchor: '2026-10-01', name: '国庆节' },
    ],
    ['2026-01-04', '2026-02-14', '2026-02-28', '2026-04-26', '2026-05-09', '2026-09-20', '2026-10-10'],
  ),
  '2025': expandBlocks(
    2025,
    [
      { from: '2025-01-01', to: '2025-01-01', anchor: '2025-01-01', name: '元旦' },
      { from: '2025-01-28', to: '2025-02-04', anchor: '2025-01-29', name: '春节' },
      { from: '2025-04-04', to: '2025-04-06', anchor: '2025-04-04', name: '清明节' },
      { from: '2025-05-01', to: '2025-05-05', anchor: '2025-05-01', name: '劳动节' },
      { from: '2025-05-31', to: '2025-06-02', anchor: '2025-05-31', name: '端午节' },
      { from: '2025-10-01', to: '2025-10-08', anchor: '2025-10-01', name: '国庆节' },
    ],
    ['2025-01-26', '2025-02-08', '2025-04-27', '2025-09-28', '2025-10-11'],
  ),
};

const outPath = path.join(__dirname, '..', 'data', 'holidays_archive.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(archive, null, 2), 'utf8');
console.log('已写入', outPath, '2025:', archive['2025'].length, '条', '2026:', archive['2026'].length, '条');
