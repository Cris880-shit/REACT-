/**
 * 一次性 Mock 企业数据注入（演示 / 测试用）
 * 用法: node scripts/seed-mock-enterprise.cjs
 */
const path = require('path');
const Database = require('better-sqlite3');
const dayjs = require('dayjs');

const DB_PATH = path.join(__dirname, '..', 'company.db');
const RANGE_START = '2026-05-01';
const RANGE_END = '2026-05-21';
const DEFAULT_PASSWORD = '123456';

const DEPARTMENTS = ['研发部', '市场部', '人事部', '行政部', '设计部'];

/** 8 名新增员工 + 保留种子员工李四、王五 */
const MOCK_EMPLOYEES = [
  { name: '张强', position: '前端高级工程师', department: '研发部', hire_date: '2023-05-10', annualQuota: 10 },
  { name: '赵敏', position: '测试工程师', department: '研发部', hire_date: '2024-03-15', annualQuota: 8 },
  { name: '何静', position: '后端工程师', department: '研发部', hire_date: '2024-01-08', annualQuota: 8 },
  { name: '刘洋', position: '市场总监', department: '市场部', hire_date: '2022-11-01', annualQuota: 10 },
  { name: '孙丽', position: '媒介经理', department: '市场部', hire_date: '2025-01-20', annualQuota: 7 },
  { name: '周伟', position: 'HRBP', department: '人事部', hire_date: '2023-08-01', annualQuota: 9 },
  { name: '吴芳', position: '行政专员', department: '行政部', hire_date: '2024-06-01', annualQuota: 6 },
  { name: '郑磊', position: '视觉设计师', department: '设计部', hire_date: '2024-09-12', annualQuota: 5 },
];

/** 原有演示员工（与新增 8 人合计 10 名普通员工） */
const LEGACY_EMPLOYEES = [
  { name: '李四', position: '后端工程师', department: '研发部', hire_date: '2021-05-15', annualQuota: 8 },
  { name: '王五', position: 'UI设计师', department: '设计部', hire_date: '2023-03-20', annualQuota: 7 },
];

/** 赵敏：5 天迟到 */
const ZHAO_MIN_LATE_DATES = new Set(['2026-05-02', '2026-05-06', '2026-05-08', '2026-05-13', '2026-05-16', '2026-05-21']);

/** 孙丽：4 天仅上午打卡 → 未打卡 */
const SUN_LI_HALF_DATES = new Set(['2026-05-03', '2026-05-10', '2026-05-14', '2026-05-19', '2026-05-21']);

/** 郑磊：5/20、5/21 无记录 */
const ZHENG_LEI_ABSENT_FROM = '2026-05-20';

const db = new Database(DB_PATH);

function isWeekday(dateStr) {
  const d = dayjs(dateStr).day();
  return d !== 0 && d !== 6;
}

function eachDateInRange(start, end, fn) {
  let cursor = dayjs(start);
  const last = dayjs(end);
  while (cursor.isBefore(last) || cursor.isSame(last, 'day')) {
    fn(cursor.format('YYYY-MM-DD'), cursor);
    cursor = cursor.add(1, 'day');
  }
}

function ensureSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS leave_balances (
      employee_id INTEGER NOT NULL,
      year INTEGER NOT NULL,
      leave_type TEXT NOT NULL,
      total_days REAL NOT NULL DEFAULT 0,
      used_days REAL NOT NULL DEFAULT 0,
      PRIMARY KEY (employee_id, year, leave_type)
    );
  `);
}

function ensureDepartments() {
  const insert = db.prepare('INSERT OR IGNORE INTO departments (name) VALUES (?)');
  DEPARTMENTS.forEach((name) => insert.run(name));
}

function upsertEmployee(emp) {
  const existing = db.prepare('SELECT id FROM employees WHERE name = ?').get(emp.name);
  if (existing) {
    db.prepare(`
      UPDATE employees
      SET position = ?, department = ?, hire_date = ?, password = ?, role = 'employee'
      WHERE id = ?
    `).run(emp.position, emp.department, emp.hire_date, DEFAULT_PASSWORD, existing.id);
    return existing.id;
  }
  const result = db
    .prepare(`
      INSERT INTO employees (name, position, department, hire_date, password, role, base_salary)
      VALUES (?, ?, ?, ?, ?, 'employee', 8000)
    `)
    .run(emp.name, emp.position, emp.department, emp.hire_date, DEFAULT_PASSWORD);
  return Number(result.lastInsertRowid);
}

function seedLeaveBalance(employeeId, annualQuota, year = 2026) {
  const upsert = db.prepare(`
    INSERT INTO leave_balances (employee_id, year, leave_type, total_days, used_days)
    VALUES (?, ?, '年假', ?, 0)
    ON CONFLICT(employee_id, year, leave_type) DO UPDATE SET
      total_days = excluded.total_days,
      used_days = 0
  `);
  upsert.run(employeeId, year, annualQuota);
}

function clearMayAttendance(employeeIds) {
  if (employeeIds.length === 0) return;
  const placeholders = employeeIds.map(() => '?').join(',');
  const removed = db
    .prepare(
      `DELETE FROM attendance WHERE employee_id IN (${placeholders}) AND date >= ? AND date <= ?`,
    )
    .run(...employeeIds, RANGE_START, RANGE_END);
  return removed.changes;
}

function insertAttendance(row) {
  db.prepare(`
    INSERT INTO attendance (employee_id, date, clock_in, clock_out, status, status_in, status_out)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    row.employeeId,
    row.date,
    row.clockIn,
    row.clockOut,
    row.status,
    row.statusIn,
    row.statusOut,
  );
}

function buildDayRecord(employeeId, date, profile) {
  if (!isWeekday(date)) return null;

  if (profile === 'zhenglei' && date >= ZHENG_LEI_ABSENT_FROM) {
    return null;
  }

  if (profile === 'sunli' && SUN_LI_HALF_DATES.has(date)) {
    return {
      employeeId,
      date,
      clockIn: '08:55:00',
      clockOut: null,
      status: '未打卡',
      statusIn: '正常',
      statusOut: null,
    };
  }

  if (profile === 'zhaomin' && ZHAO_MIN_LATE_DATES.has(date)) {
    return {
      employeeId,
      date,
      clockIn: '09:15:00',
      clockOut: '18:05:00',
      status: '迟到',
      statusIn: '迟到',
      statusOut: '正常',
    };
  }

  if (profile === 'zhangqiang') {
    return {
      employeeId,
      date,
      clockIn: '08:50:00',
      clockOut: '18:10:00',
      status: '正常',
      statusIn: '正常',
      statusOut: '正常',
    };
  }

  if (profile === 'liuyang' && ['2026-05-11', '2026-05-18'].includes(date)) {
    return {
      employeeId,
      date,
      clockIn: '08:58:00',
      clockOut: '17:40:00',
      status: '早退',
      statusIn: '正常',
      statusOut: '早退',
    };
  }

  if (profile === 'wufang' && date === '2026-05-04') {
    return {
      employeeId,
      date,
      clockIn: '09:12:00',
      clockOut: '18:00:00',
      status: '迟到',
      statusIn: '迟到',
      statusOut: '正常',
    };
  }

  if (profile === 'zhouwei' && date === '2026-05-07') {
    return {
      employeeId,
      date,
      clockIn: '08:55:00',
      clockOut: null,
      status: '未打卡',
      statusIn: '正常',
      statusOut: null,
    };
  }

  // 默认：正常出勤（下班不早于班次 18:30）
  return {
    employeeId,
    date,
    clockIn: '08:55:00',
    clockOut: '18:30:00',
    status: '正常',
    statusIn: '正常',
    statusOut: '正常',
  };
}

function seedEmployeeAttendance(employeeId, profile) {
  let count = 0;
  eachDateInRange(RANGE_START, RANGE_END, (date) => {
    const record = buildDayRecord(employeeId, date, profile);
    if (record) {
      insertAttendance(record);
      count += 1;
    }
  });
  return count;
}

function main() {
  console.log('[seed] 连接数据库:', DB_PATH);
  ensureSchema();
  ensureDepartments();

  const profileByName = {
    张强: 'zhangqiang',
    赵敏: 'zhaomin',
    何静: 'default',
    刘洋: 'liuyang',
    孙丽: 'sunli',
    周伟: 'zhouwei',
    吴芳: 'wufang',
    郑磊: 'zhenglei',
    李四: 'default',
    王五: 'default',
  };

  const allEmployees = [...MOCK_EMPLOYEES, ...LEGACY_EMPLOYEES];
  const employeeIds = [];

  console.log('[seed] 写入/更新员工（8 名新增 + 李四、王五）…');
  allEmployees.forEach((emp) => {
    const id = upsertEmployee(emp);
    employeeIds.push(id);
    seedLeaveBalance(id, emp.annualQuota);
    console.log(`  ✓ ${emp.name} (id=${id}) 年假额度 ${emp.annualQuota} 天`);
  });

  const cleared = clearMayAttendance(employeeIds);
  console.log(`[seed] 已清理 5 月旧考勤 ${cleared} 条`);

  const insertMany = db.transaction(() => {
    allEmployees.forEach((emp) => {
      const id = db.prepare('SELECT id FROM employees WHERE name = ?').get(emp.name).id;
      const profile = profileByName[emp.name] || 'default';
      const n = seedEmployeeAttendance(id, profile);
      console.log(`  ✓ ${emp.name} 5月考勤 ${n} 条 (${profile})`);
    });
  });
  insertMany();

  const employeeCount = db
    .prepare(
      `SELECT COUNT(*) AS c FROM employees WHERE (role IS NULL OR role = 'employee') AND LOWER(TRIM(name)) != 'admin'`,
    )
    .get().c;
  const attendanceMay = db
    .prepare('SELECT COUNT(*) AS c FROM attendance WHERE date >= ? AND date <= ?')
    .get(RANGE_START, RANGE_END).c;

  console.log('\n[seed] 完成');
  console.log(`  普通员工共 ${employeeCount} 人（目标 10 人：8 新增 + 李四 + 王五）`);
  console.log(`  2026-05 考勤流水共 ${attendanceMay} 条`);
  console.log('  初始密码均为 123456，角色均为 employee');
  console.log('\n请重启后端: npm run server');
}

try {
  main();
} finally {
  db.close();
}
