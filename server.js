const express = require('express');
const Database = require('better-sqlite3');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const https = require('https');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const XLSX = require('xlsx');
const ExcelJS = require('exceljs');
const dayjs = require('dayjs');
const {
  ensureHolidayCalendarsTable,
  ensureHolidayYearSynced,
  forceSyncHolidayYear,
  checkIsWorkDay: checkIsWorkDayFromDb,
  getCalendarDisplayLabel,
  buildWorkdayMap: buildWorkdayMapFromDb,
  buildYearRulesMap,
  bootstrapHolidayCalendars,
} = require('./lib/holidayCalendar');

/** 加载根目录 .env（WX_APPID / WX_SECRET 等），不依赖额外 npm 包 */
const loadEnvFile = () => {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  fs.readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) return;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    });
};
loadEnvFile();

const MP_WEIXIN_APPID = 'wx1f812a3549818be4';

const app = express();
const PORT = 3001;

// JWT 密钥
const jwtSecret = 'your-secret-key-change-in-production';

// 启用 CORS（小程序与 Web 端跨域访问需要）
app.use(cors());
// urlencoded 放 json 之前，优先解析小程序表单登录
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(express.json({
  limit: '1mb',
  verify: (req, res, buf) => {
    if (req.path === '/api/mp/login') {
      req.rawBody = buf.toString('utf8');
    }
  },
}));
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    // 微信对 4xx 会清空 res.data，必须返回 HTTP 200
    return res.status(200).json({
      success: false,
      code: 400,
      error: '请求体不是合法 JSON，请检查 content-type 与 data 格式',
      msg: err.message || 'JSON parse failed',
      rawBody: req.rawBody ? String(req.rawBody).slice(0, 200) : '',
    });
  }
  next(err);
});

// Debug：记录每个请求，便于排查 404
app.use((req, res, next) => {
  console.log('收到请求:', req.method, req.url);
  next();
});

// 设置静态目录
app.use('/uploads', express.static('uploads'));

// 配置 multer 存储
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, 'uploads', 'avatars');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, `avatar-${uniqueSuffix}${ext}`);
  }
});

const upload = multer({ storage });

// Token 验证中间件
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: '未授权，请先登录' });
  }
  
  jwt.verify(token, jwtSecret, (err, user) => {
    if (err) {
      return res.status(403).json({ error: '无效的 Token' });
    }
    req.user = user;
    next();
  });
};

const requireAdmin = (req, res, next) => {
  const user = req.user || resolveAuthUser(req);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: '权限不足，仅管理员可操作' });
  }
  next();
};

/** 微信小程序对 HTTP 4xx 会清空 res.data，业务错误统一用 200 包裹 */
const sendMpSafeError = (res, statusCode, message) =>
  res.status(200).json({
    success: false,
    code: statusCode,
    error: message,
    message,
  });

/** 审批动作归一化：approve/approved → approved，reject/rejected → rejected */
const normalizeAuditAction = (action) => {
  const value = String(action || '').trim().toLowerCase();
  if (value === 'approve' || value === 'approved') return 'approved';
  if (value === 'reject' || value === 'rejected') return 'rejected';
  return null;
};

/** 请假/补卡路径动作：approve/reject */
const normalizeApplicationPathAction = (action) => {
  const value = String(action || '').trim().toLowerCase();
  if (value === 'approve' || value === 'approved') return 'approve';
  if (value === 'reject' || value === 'rejected') return 'reject';
  return null;
};

const resolveAuthUser = (req) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return null;
  try {
    return jwt.verify(token, jwtSecret);
  } catch (error) {
    return null;
  }
};

// 初始化数据库
const db = new Database('./company.db');

// 创建 employees 表
const createTable = `
  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    position TEXT NOT NULL,
    department TEXT NOT NULL,
    hire_date TEXT NOT NULL,
    avatar_path TEXT,
    password TEXT NOT NULL DEFAULT '123456',
    role TEXT NOT NULL DEFAULT 'employee'
  );
`;
db.exec(createTable);

const ensureEmployeeAuthColumns = () => {
  const existingColumns = db.prepare('PRAGMA table_info(employees)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  const requiredColumns = [
    { name: 'password', sql: "ALTER TABLE employees ADD COLUMN password TEXT NOT NULL DEFAULT '123456'" },
    { name: 'role', sql: "ALTER TABLE employees ADD COLUMN role TEXT NOT NULL DEFAULT 'employee'" }
  ];

  requiredColumns.forEach(({ name, sql }) => {
    if (!columnSet.has(name)) {
      db.exec(sql);
      console.log(`employees 已补齐字段: ${name}`);
    }
  });

  db.exec("UPDATE employees SET role = 'admin' WHERE id = 1 OR name = 'admin' OR department = '管理员'");
};

const ensureEmployeePayrollColumns = () => {
  const existingColumns = db.prepare('PRAGMA table_info(employees)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  const requiredColumns = [
    { name: 'base_salary', sql: 'ALTER TABLE employees ADD COLUMN base_salary REAL DEFAULT 8000' },
    { name: 'birthday', sql: 'ALTER TABLE employees ADD COLUMN birthday TEXT' },
  ];

  requiredColumns.forEach(({ name, sql }) => {
    if (!columnSet.has(name)) {
      db.exec(sql);
      console.log(`employees 已补齐字段: ${name}`);
    }
  });

  db.exec("UPDATE employees SET base_salary = 8000 WHERE base_salary IS NULL");
};

const ensureEmployeeWxOpenidColumn = () => {
  const existingColumns = db.prepare('PRAGMA table_info(employees)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  if (!columnSet.has('wx_openid')) {
    db.exec('ALTER TABLE employees ADD COLUMN wx_openid TEXT');
    console.log('employees 已补齐字段: wx_openid');
  }
};
ensureEmployeeAuthColumns();
ensureEmployeePayrollColumns();
ensureEmployeeWxOpenidColumn();

const ensureEmployeeTenureColumns = () => {
  const existingColumns = db.prepare('PRAGMA table_info(employees)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  if (!columnSet.has('prior_work_years')) {
    db.exec('ALTER TABLE employees ADD COLUMN prior_work_years INTEGER NOT NULL DEFAULT 0');
    console.log('employees 已补齐字段: prior_work_years');
  }
};
ensureEmployeeTenureColumns();

const ensureEmployeeStatusColumn = () => {
  const existingColumns = db.prepare('PRAGMA table_info(employees)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  if (!columnSet.has('status')) {
    db.exec("ALTER TABLE employees ADD COLUMN status TEXT NOT NULL DEFAULT 'NORMAL'");
    console.log('employees 已补齐字段: status');
  }
};
ensureEmployeeStatusColumn();

const ensureEmployeeGenderColumn = () => {
  const existingColumns = db.prepare('PRAGMA table_info(employees)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  if (!columnSet.has('gender')) {
    db.exec("ALTER TABLE employees ADD COLUMN gender TEXT NOT NULL DEFAULT 'MALE'");
    console.log('employees 已补齐字段: gender');
  }
};
ensureEmployeeGenderColumn();

const normalizeEmployeeGender = (gender) => {
  const raw = String(gender || 'MALE').trim().toUpperCase();
  return raw === 'FEMALE' ? 'FEMALE' : 'MALE';
};

const syncEmployeeGenderDemoData = () => {
  const genderByName = {
    王五: 'MALE',
    赵六: 'MALE',
    钱七: 'FEMALE',
    孙八: 'FEMALE',
    张三: 'MALE',
    李四: 'MALE',
  };
  Object.entries(genderByName).forEach(([name, gender]) => {
    db.prepare('UPDATE employees SET gender = ? WHERE name = ?').run(gender, name);
  });
};
syncEmployeeGenderDemoData();

const LEAVE_HANDOVER_DAYS = 7;

const getEarliestLeaveStartDate = () => dayjs().add(LEAVE_HANDOVER_DAYS, 'day').startOf('day');

const isLeaveStartDateValid = (startDate) => {
  const start = dayjs(String(startDate).slice(0, 10)).startOf('day');
  if (!start.isValid()) return false;
  return !start.isBefore(getEarliestLeaveStartDate());
};

const EMPLOYEE_STATUS = {
  NORMAL: 'NORMAL',
  ON_LEAVE: 'ON_LEAVE',
  PREGNANT: 'PREGNANT',
};

const isEmployeeAttendanceExempt = (status) =>
  status === EMPLOYEE_STATUS.ON_LEAVE || status === EMPLOYEE_STATUS.PREGNANT;

const getEmployeeStatusById = (employeeId) => {
  const row = db.prepare('SELECT status FROM employees WHERE id = ?').get(employeeId);
  return row?.status || EMPLOYEE_STATUS.NORMAL;
};

const isEmployeeAttendanceExemptById = (employeeId) =>
  isEmployeeAttendanceExempt(getEmployeeStatusById(employeeId));

const seedStatusDemoEmployees = () => {
  const demos = [
    { name: '赵六', position: '行政助理', department: '行政部', hire_date: '2024-01-10', prior_work_years: 0, status: EMPLOYEE_STATUS.NORMAL },
    { name: '钱七', position: '财务专员', department: '财务部', hire_date: '2021-05-20', prior_work_years: 3, status: EMPLOYEE_STATUS.ON_LEAVE },
    { name: '孙八', position: '人事主管', department: '人事部', hire_date: '2015-08-01', prior_work_years: 6, status: EMPLOYEE_STATUS.PREGNANT },
  ];
  demos.forEach((emp) => {
    const existing = db.prepare('SELECT id FROM employees WHERE name = ?').get(emp.name);
    if (existing) {
      db.prepare(`
        UPDATE employees
        SET position = ?, department = ?, hire_date = ?, prior_work_years = ?, status = ?
        WHERE id = ?
      `).run(emp.position, emp.department, emp.hire_date, emp.prior_work_years, emp.status, existing.id);
    } else {
      db.prepare(`
        INSERT INTO employees (name, position, department, hire_date, prior_work_years, status, password, role)
        VALUES (?, ?, ?, ?, ?, ?, '123456', 'employee')
      `).run(emp.name, emp.position, emp.department, emp.hire_date, emp.prior_work_years, emp.status);
    }
  });
  // console.log('已同步员工状态演示数据: 赵六 / 钱七 / 孙八');
};
seedStatusDemoEmployees();

/** 按《职工带薪年休假条例》核算累计工龄与法定年假 */
const calculateAnnualLeave = (hireDate, priorWorkYears = 0) => {
  const prior = Number(priorWorkYears) || 0;
  if (!hireDate) {
    return { totalWorkYears: prior, annualLeaveTotal: prior < 1 ? 0 : prior < 10 ? 5 : prior < 20 ? 10 : 15 };
  }
  const hire = new Date(`${hireDate}T00:00:00`);
  if (Number.isNaN(hire.getTime())) {
    return { totalWorkYears: prior, annualLeaveTotal: 0 };
  }
  const now = new Date();
  let currentCompanyYears = now.getFullYear() - hire.getFullYear();
  const monthDiff = now.getMonth() - hire.getMonth();
  const dayDiff = now.getDate() - hire.getDate();
  if (monthDiff < 0 || (monthDiff === 0 && dayDiff < 0)) currentCompanyYears -= 1;
  currentCompanyYears = Math.max(0, currentCompanyYears);
  const totalWorkYears = currentCompanyYears + prior;
  let annualLeaveTotal = 0;
  if (totalWorkYears >= 1) {
    if (totalWorkYears < 10) annualLeaveTotal = 5;
    else if (totalWorkYears < 20) annualLeaveTotal = 10;
    else annualLeaveTotal = 15;
  }
  return { totalWorkYears, annualLeaveTotal };
};

const enrichEmployeeWithAnnualLeave = (employee) => {
  if (!employee) return employee;
  const prior = employee.prior_work_years ?? 0;
  const status = employee.status || EMPLOYEE_STATUS.NORMAL;
  const { totalWorkYears, annualLeaveTotal } = calculateAnnualLeave(employee.hire_date, prior);
  return {
    ...employee,
    prior_work_years: prior,
    status,
    attendanceExempt: isEmployeeAttendanceExempt(status),
    totalWorkYears,
    annualLeaveTotal,
  };
};

const getWeixinMiniProgramConfig = () => ({
  appId:
    process.env.WECHAT_APPID ||
    process.env.WX_APPID ||
    MP_WEIXIN_APPID,
  secret: process.env.WECHAT_SECRET || process.env.WX_SECRET || '',
});

/** 小程序 code 换取 openid */
const exchangeWeixinCodeForOpenid = (code) =>
  new Promise((resolve, reject) => {
    const { appId, secret } = getWeixinMiniProgramConfig();
    if (!appId) {
      reject(new Error('微信小程序 AppID 未配置，请在 .env 中设置 WX_APPID'));
      return;
    }
    if (!secret) {
      reject(
        new Error(
          '微信小程序 AppSecret 未配置，请在项目根目录 .env 中设置 WX_SECRET（微信公众平台-开发-开发管理-开发设置）',
        ),
      );
      return;
    }
    const url =
      'https://api.weixin.qq.com/sns/jscode2session' +
      `?appid=${encodeURIComponent(appId)}` +
      `&secret=${encodeURIComponent(secret)}` +
      `&js_code=${encodeURIComponent(code)}` +
      '&grant_type=authorization_code';
    https
      .get(url, (resp) => {
        let raw = '';
        resp.on('data', (chunk) => {
          raw += chunk;
        });
        resp.on('end', () => {
          try {
            const json = JSON.parse(raw);
            if (json.errcode) {
              reject(new Error(json.errmsg || '微信 jscode2session 失败'));
              return;
            }
            if (!json.openid) {
              reject(new Error('未获取到微信 openid'));
              return;
            }
            resolve(json.openid);
          } catch (error) {
            reject(error);
          }
        });
      })
      .on('error', reject);
  });

// 创建 users 表
const createUsersTable = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL
  );
`;
db.exec(createUsersTable);

// 创建 departments 表
const createDepartmentsTable = `
  CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE
  );
`;
db.exec(createDepartmentsTable);

// 创建 attendance 表
const createAttendanceTable = `
  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    clock_in TEXT,
    clock_out TEXT,
    status TEXT,
    status_in TEXT,
    status_out TEXT
  );
`;
db.exec(createAttendanceTable);

// 创建系统设置表
const createSystemSettingsTable = `
  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`;
db.exec(createSystemSettingsTable);

// 创建操作日志表
const createAuditLogsTable = `
  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operator TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at TEXT NOT NULL,
    details TEXT
  );
`;
db.exec(createAuditLogsTable);

// 创建请假申请表
const createLeaveRequestsTable = `
  CREATE TABLE IF NOT EXISTS leave_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('事假', '病假', '年假')),
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected'))
  );
`;
db.exec(createLeaveRequestsTable);

// 创建班次、员工班次、节假日表
const createShiftsTable = `
  CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    grace_period_minutes INTEGER NOT NULL DEFAULT 0
  );
`;
db.exec(createShiftsTable);

const createEmployeeShiftsTable = `
  CREATE TABLE IF NOT EXISTS employee_shifts (
    employee_id INTEGER PRIMARY KEY,
    shift_id INTEGER NOT NULL
  );
`;
db.exec(createEmployeeShiftsTable);

const createHolidaysTable = `
  CREATE TABLE IF NOT EXISTS holidays (
    date TEXT PRIMARY KEY,
    name TEXT NOT NULL
  );
`;
db.exec(createHolidaysTable);

const createNoticesTable = `
  CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    effective_date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    is_active INTEGER NOT NULL DEFAULT 1
  );
`;
db.exec(createNoticesTable);

const createNoticeReadsTable = `
  CREATE TABLE IF NOT EXISTS notice_reads (
    notice_id INTEGER NOT NULL,
    employee_id INTEGER NOT NULL,
    read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (notice_id, employee_id)
  );
`;
db.exec(createNoticeReadsTable);

const createEmployeeMessagesTable = `
  CREATE TABLE IF NOT EXISTS employee_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'reminder',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;
db.exec(createEmployeeMessagesTable);

const createAttendanceAppealsTable = `
  CREATE TABLE IF NOT EXISTS attendance_appeals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    attendance_id INTEGER,
    date TEXT NOT NULL,
    reason TEXT NOT NULL,
    original_status TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;
db.exec(createAttendanceAppealsTable);

const createOvertimeRequestsTable = `
  CREATE TABLE IF NOT EXISTS overtime_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    duration REAL NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('flex', 'cash')),
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;
db.exec(createOvertimeRequestsTable);

const createEarlyLeaveRequestsTable = `
  CREATE TABLE IF NOT EXISTS early_leave_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    planned_leave_time TEXT NOT NULL,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`;
db.exec(createEarlyLeaveRequestsTable);
db.exec('CREATE INDEX IF NOT EXISTS idx_early_leave_employee_date ON early_leave_requests(employee_id, date)');

const createPayrollSnapshotsTable = `
  CREATE TABLE IF NOT EXISTS payroll_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL,
    month TEXT NOT NULL,
    base_salary REAL NOT NULL DEFAULT 8000,
    estimated_income REAL NOT NULL DEFAULT 0,
    late_deduction REAL NOT NULL DEFAULT 0,
    absence_deduction REAL NOT NULL DEFAULT 0,
    early_leave_deduction REAL NOT NULL DEFAULT 0,
    abnormal_days INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(employee_id, month)
  );
`;
db.exec(createPayrollSnapshotsTable);

const ensureLeaveBalancesTable = () => {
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
};
ensureLeaveBalancesTable();

// 兼容旧库结构：补齐 leave_requests 缺失字段
const ensureLeaveRequestColumns = () => {
  const existingColumns = db.prepare('PRAGMA table_info(leave_requests)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  const requiredColumns = [
    { name: 'reason', sql: "ALTER TABLE leave_requests ADD COLUMN reason TEXT" },
    { name: 'status', sql: "ALTER TABLE leave_requests ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'" }
  ];

  requiredColumns.forEach(({ name, sql }) => {
    if (!columnSet.has(name)) {
      db.exec(sql);
      console.log(`leave_requests 已补齐字段: ${name}`);
    }
  });
};
ensureLeaveRequestColumns();

const seedDemoLeaveRequests = () => {
  const demoLeaves = [
    {
      name: '孙八',
      type: '孕假',
      start_date: '2026-05-05',
      end_date: '2026-09-05',
      reason: '产假',
      status: 'approved',
    },
    {
      name: '钱七',
      type: '事假',
      start_date: '2026-05-01',
      end_date: '2026-07-31',
      reason: '带薪休假',
      status: 'approved',
    },
  ];

  demoLeaves.forEach((leave) => {
    const employee = db.prepare('SELECT id FROM employees WHERE name = ?').get(leave.name);
    if (!employee) return;

    const existing = db.prepare(`
      SELECT id FROM leave_requests
      WHERE employee_id = ? AND type = ? AND start_date = ?
    `).get(employee.id, leave.type, leave.start_date);

    if (existing) {
      db.prepare(`
        UPDATE leave_requests
        SET end_date = ?, reason = ?, status = ?
        WHERE id = ?
      `).run(leave.end_date, leave.reason, leave.status, existing.id);
    } else {
      db.prepare(`
        INSERT INTO leave_requests (employee_id, start_date, end_date, type, reason, status)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(employee.id, leave.start_date, leave.end_date, leave.type, leave.reason, leave.status);
    }
  });

  // console.log('已同步演示请假单: 孙八(2026-05-05 孕假) / 钱七(事假)');
};
seedDemoLeaveRequests();

// 兼容旧库结构：补齐 attendance 缺失列（SQLite 不稳定支持 IF NOT EXISTS）
const ensureAttendanceColumns = () => {
  const existingColumns = db.prepare("PRAGMA table_info(attendance)").all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  const requiredColumns = [
    { name: 'status', sql: "ALTER TABLE attendance ADD COLUMN status TEXT DEFAULT '未打卡'" },
    { name: 'status_in', sql: "ALTER TABLE attendance ADD COLUMN status_in TEXT" },
    { name: 'status_out', sql: "ALTER TABLE attendance ADD COLUMN status_out TEXT" },
    { name: 'remark', sql: 'ALTER TABLE attendance ADD COLUMN remark TEXT' },
  ];

  requiredColumns.forEach(({ name, sql }) => {
    if (!columnSet.has(name)) {
      db.exec(sql);
      console.log(`attendance 已补齐字段: ${name}`);
    }
  });
};
ensureAttendanceColumns();

// 初始化默认考勤规则
const initAttendanceSettings = () => {
  const defaults = [
    { key: 'work_start_time', value: '09:00:00' },
    { key: 'work_end_time', value: '18:30:00' }
  ];
  const upsert = db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO NOTHING
  `);
  defaults.forEach((item) => upsert.run(item.key, item.value));
};
initAttendanceSettings();

const initPayrollSettings = () => {
  const defaults = [
    { key: 'default_base_salary', value: '8000' },
    { key: 'overtime_hourly_rate', value: '50' },
    { key: 'late_deduction_per_occurrence', value: '175' },
    { key: 'absence_deduction_per_occurrence', value: '200' },
    { key: 'early_leave_deduction_per_occurrence', value: '175' },
    { key: 'leave_deduction_per_day', value: '150' },
    { key: 'full_attendance_bonus_base', value: '200' },
    { key: 'full_attendance_consecutive_bonus', value: '20' },
    { key: 'full_attendance_bonus_cap', value: '300' },
    { key: 'monthly_late_exemption_quota', value: '0' },
    { key: 'standard_work_hours_per_day', value: '8' },
    { key: 'holiday_overtime_multiplier', value: '2' },
  ];
  const upsert = db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO NOTHING
  `);
  defaults.forEach((item) => upsert.run(item.key, item.value));
};
initPayrollSettings();

/** 将薪资制度参数同步为最新政策（启动时 upsert，确保旧库也能生效） */
const migratePayrollPolicySettings = () => {
  const policy = [
    ['late_deduction_per_occurrence', '175'],
    ['absence_deduction_per_occurrence', '200'],
    ['early_leave_deduction_per_occurrence', '175'],
    ['leave_deduction_per_day', '150'],
    ['full_attendance_bonus_base', '200'],
    ['full_attendance_consecutive_bonus', '20'],
    ['full_attendance_bonus_cap', '300'],
    ['monthly_late_exemption_quota', '0'],
  ];
  const upsert = db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `);
  policy.forEach(([key, value]) => upsert.run(key, value));
};
migratePayrollPolicySettings();

const ensurePayrollSnapshotColumns = () => {
  const existingColumns = db.prepare('PRAGMA table_info(payroll_snapshots)').all();
  const columnSet = new Set(existingColumns.map((column) => column.name));
  const requiredColumns = [
    { name: 'leave_deduction', sql: 'ALTER TABLE payroll_snapshots ADD COLUMN leave_deduction REAL NOT NULL DEFAULT 0' },
    { name: 'full_attendance_bonus', sql: 'ALTER TABLE payroll_snapshots ADD COLUMN full_attendance_bonus REAL NOT NULL DEFAULT 0' },
  ];
  requiredColumns.forEach(({ name, sql }) => {
    if (!columnSet.has(name)) {
      db.exec(sql);
      console.log(`payroll_snapshots 已补齐字段: ${name}`);
    }
  });
};
ensurePayrollSnapshotColumns();

const getPayrollSettings = () => {
  const keys = [
    'default_base_salary',
    'overtime_hourly_rate',
    'late_deduction_per_occurrence',
    'absence_deduction_per_occurrence',
    'absence_deduction_per_day',
    'early_leave_deduction_per_occurrence',
    'leave_deduction_per_day',
    'full_attendance_bonus_base',
    'full_attendance_consecutive_bonus',
    'full_attendance_bonus_cap',
    'monthly_late_exemption_quota',
    'standard_work_hours_per_day',
    'holiday_overtime_multiplier',
  ];
  const rows = db.prepare(`SELECT key, value FROM system_settings WHERE key IN (${keys.map(() => '?').join(',')})`).all(...keys);
  const map = rows.reduce((acc, row) => {
    acc[row.key] = row.value;
    return acc;
  }, {});
  return {
    defaultBaseSalary: Number(map.default_base_salary || 8000),
    overtimeHourlyRate: Number(map.overtime_hourly_rate || 50),
    lateDeduction: Number(map.late_deduction_per_occurrence || 175),
    absenceDeduction: Number(
      map.absence_deduction_per_occurrence || map.absence_deduction_per_day || 200,
    ),
    earlyLeaveDeduction: Number(
      map.early_leave_deduction_per_occurrence || map.late_deduction_per_occurrence || 175,
    ),
    leaveDeductionPerDay: Number(map.leave_deduction_per_day || 150),
    fullAttendanceBonusBase: Number(map.full_attendance_bonus_base || 200),
    fullAttendanceConsecutiveBonus: Number(map.full_attendance_consecutive_bonus || 20),
    fullAttendanceBonusCap: Number(map.full_attendance_bonus_cap || 300),
    monthlyLateExemptionQuota: Number(map.monthly_late_exemption_quota || 0),
    standardWorkHours: Number(map.standard_work_hours_per_day || 8),
    holidayOvertimeMultiplier: Number(map.holiday_overtime_multiplier || 2),
  };
};

const getAttendanceRules = () => {
  const rows = db.prepare("SELECT key, value FROM system_settings WHERE key IN ('work_start_time', 'work_end_time')").all();
  const map = rows.reduce((acc, row) => {
    acc[row.key] = row.value;
    return acc;
  }, {});
  return {
    workStartTime: map.work_start_time || '09:00:00',
    workEndTime: map.work_end_time || '18:30:00'
  };
};

const resolveOperator = (req) => {
  const user = resolveAuthUser(req);
  return user?.username || `user-${user?.id || 'unknown'}`;
};

const PROTECTED_ADMIN_MESSAGE = '系统内置管理员账号禁止修改或删除';

const getEmployeeIdentity = (idOrName) => {
  const key = String(idOrName ?? '').trim();
  if (!key) return null;
  return db
    .prepare('SELECT id, name, role FROM employees WHERE id = ? OR CAST(id AS TEXT) = ? OR LOWER(TRIM(name)) = LOWER(?)')
    .get(key, key, key);
};

/** 内置超级管理员（login: admin / id=1 种子账户） */
const isProtectedSystemAdmin = (employeeOrIdOrName) => {
  const row =
    employeeOrIdOrName && typeof employeeOrIdOrName === 'object'
      ? employeeOrIdOrName
      : getEmployeeIdentity(employeeOrIdOrName);
  if (!row) return false;
  const name = String(row.name || '').trim().toLowerCase();
  if (name === 'admin') return true;
  if (Number(row.id) === 1 && row.role === 'admin') return true;
  return false;
};

const rejectProtectedAdminOp = (res) =>
  res.status(400).json({ success: false, message: PROTECTED_ADMIN_MESSAGE });

/** 考勤统计 / 异常预警仅包含普通员工（排除系统管理员） */
const EMPLOYEE_ONLY_WHERE = "(role IS NULL OR role != 'admin') AND LOWER(TRIM(name)) != 'admin'";
const EMPLOYEE_ONLY_WHERE_E = "(e.role IS NULL OR e.role != 'admin') AND LOWER(TRIM(e.name)) != 'admin'";

const isAttendanceEligibleEmployee = (employeeRow) => {
  if (!employeeRow) return false;
  if (employeeRow.role === 'admin') return false;
  if (String(employeeRow.name || '').trim().toLowerCase() === 'admin') return false;
  return true;
};

/** 启动时清理管理员历史考勤脏数据，避免污染仪表盘饼图 */
const purgeAdminAttendanceData = () => {
  try {
    const adminRows = db
      .prepare("SELECT id, name FROM employees WHERE role = 'admin' OR LOWER(TRIM(name)) = 'admin'")
      .all();
    if (adminRows.length === 0) return;

    const ids = adminRows.map((row) => row.id);
    const placeholders = ids.map(() => '?').join(',');
    const removed = db.prepare(`DELETE FROM attendance WHERE employee_id IN (${placeholders})`).run(...ids);
    if (removed.changes > 0) {
      console.log(
        `[cleanup] 已清理 ${removed.changes} 条管理员历史考勤记录（${adminRows.map((r) => r.name).join('、')}）`,
      );
    }
  } catch (error) {
    console.error('[cleanup] 清理管理员考勤数据失败:', error);
  }
};

const writeAuditLog = (operator, action, before, after) => {
  const insert = db.prepare('INSERT INTO audit_logs (operator, action, created_at, details) VALUES (?, ?, ?, ?)');
  insert.run(
    operator,
    action,
    new Date().toISOString(),
    JSON.stringify({ before, after })
  );
};

/** 查询日是否在已批准请假区间内（日期均为 YYYY-MM-DD） */
const hasApprovedLeaveOnDate = (employeeId, dateStr) => {
  const row = db.prepare(`
    SELECT id FROM leave_requests
    WHERE employee_id = ?
      AND status = 'approved'
      AND start_date <= ?
      AND end_date >= ?
    LIMIT 1
  `).get(employeeId, dateStr, dateStr);
  return !!row;
};

/** 获取指定日期生效的已批准请假单 */
const getActiveApprovedLeaveOnDate = (employeeId, dateStr) =>
  db.prepare(`
    SELECT id, type, start_date, end_date FROM leave_requests
    WHERE employee_id = ?
      AND status = 'approved'
      AND start_date <= ?
      AND end_date >= ?
    ORDER BY id DESC
    LIMIT 1
  `).get(employeeId, dateStr, dateStr) || null;

const resolveLeaveExemptDisplayStatus = (employeeId, dateStr) => {
  const employeeStatus = getEmployeeStatusById(employeeId);
  if (!isEmployeeAttendanceExempt(employeeStatus)) return null;
  if (!hasApprovedLeaveOnDate(employeeId, dateStr)) return null;

  const activeLeave = getActiveApprovedLeaveOnDate(employeeId, dateStr);
  const leaveType = String(activeLeave?.type || '');
  if (
    employeeStatus === EMPLOYEE_STATUS.PREGNANT ||
    leaveType.includes('孕') ||
    leaveType.includes('产')
  ) {
    return '产假中(免卡)';
  }
  return '放假';
};

/** 当日是否已有已批准的早退申请（因果前置审批） */
const hasApprovedAppealOnDate = (employeeId, dateStr) => {
  const row = db.prepare(`
    SELECT id FROM attendance_appeals
    WHERE employee_id = ? AND date = ? AND status = 'approved'
    LIMIT 1
  `).get(employeeId, dateStr);
  return !!row;
};

const hasApprovedEarlyLeaveOnDate = (employeeId, dateStr) => {
  const row = db.prepare(`
    SELECT id FROM early_leave_requests
    WHERE employee_id = ?
      AND date = ?
      AND status = 'approved'
    LIMIT 1
  `).get(employeeId, dateStr);
  return !!row;
};

const isAbnormalEarlyLeaveStatus = (status) =>
  status === '异常早退' || status === '早退' || status === '早退(异常)';

const isApprovedEarlyLeaveStatus = (status) =>
  status === '已审批早退' || status === '申诉通过';

/** 薪资统计：严格大于今天的日子不参与任何扣款/异常计数 */
const isStrictlyFutureDate = (dateString, today = dayjs()) => {
  const dateKey = dayjs(dateString).format('YYYY-MM-DD');
  if (!dayjs(dateKey).isValid()) return false;
  return dayjs(dateKey).startOf('day').isAfter(today.startOf('day'), 'day');
};

const isPayrollCountableDate = (dateString, today = dayjs()) => !isStrictlyFutureDate(dateString, today);

/** 算薪有效区间截止日：当月月末与今天取较早者 */
const getPayrollPeriodEnd = (monthStr, today = dayjs()) => {
  const start = `${monthStr}-01`;
  const monthEnd = dayjs(start).endOf('month');
  const todayStart = today.startOf('day');
  return monthEnd.isAfter(todayStart) ? todayStart : monthEnd;
};

/**
 * 是否应计入「异常早退」扣款：仅截至今天、工作日/补班日，且排除请假与已批早退
 */
const isChargeableAbnormalEarlyLeave = (employeeId, record, workEndTime, today = dayjs()) => {
  if (!record) return false;
  const dateKey = dayjs(record.date).format('YYYY-MM-DD');
  if (!dayjs(dateKey).isValid()) return false;
  if (!isPayrollCountableDate(dateKey, today)) return false;

  if (!checkIsWorkDay(dateKey)) return false;
  if (hasApprovedLeaveOnDate(employeeId, dateKey)) return false;
  if (hasApprovedEarlyLeaveOnDate(employeeId, dateKey)) return false;
  if (hasApprovedAppealOnDate(employeeId, dateKey)) return false;

  // 状态锁：综合状态已判正常 / 申诉或早退已通过 → 禁止再用打卡时间二次扣款
  if (
    record.status === '正常' ||
    record.status === '申诉通过' ||
    isApprovedEarlyLeaveStatus(record.status)
  ) {
    return false;
  }

  if (isAbnormalEarlyLeaveStatus(record.status) || isAbnormalEarlyLeaveStatus(record.status_out)) {
    return true;
  }

  return false;
};

/** 员工当日班次基准（个人班次优先，否则系统规则 09:00–18:30） */
const getEmployeeWorkSchedule = (employeeId) => {
  const shift = getEmployeeShift(employeeId);
  const rules = getAttendanceRules();
  return {
    workStartTime: shift?.start_time || rules.workStartTime,
    workEndTime: shift?.end_time || rules.workEndTime,
    gracePeriodMinutes: Number(shift?.grace_period_minutes || 0),
  };
};

/** 解析打卡时刻：优先使用客户端上报，否则取服务器当前时间 */
const resolvePunchMoment = (input = {}) => {
  const serverNow = new Date();
  const date = input.punchDate || dayjs(serverNow).format('YYYY-MM-DD');
  const rawTime = input.punchTime || dayjs(serverNow).format('HH:mm:ss');
  const parsed = dayjs(rawTime, ['HH:mm:ss', 'HH:mm']);
  const time = parsed.isValid() ? parsed.format('HH:mm:ss') : dayjs(serverNow).format('HH:mm:ss');
  return { date, time };
};

/**
 * 上班打卡：实际时间 ≤ 上班时间(+宽限) → 正常，否则迟到
 */
const resolveClockInStatus = (clockTime, workStartTime, gracePeriodMinutes = 0) => {
  const clock = dayjs(clockTime, ['HH:mm:ss', 'HH:mm']);
  const threshold = dayjs(workStartTime, 'HH:mm:ss').add(gracePeriodMinutes, 'minute');
  if (!clock.isValid() || !threshold.isValid()) {
    return { statusIn: '正常' };
  }
  return { statusIn: clock.isAfter(threshold) ? '迟到' : '正常' };
};

/**
 * 下班打卡：实际时间 ≥ 下班时间 → 正常；早于下班 → 早退（请假/已批早退豁免）
 */
const resolveClockOutStatus = (employeeId, dateStr, clockTime, workEndTime) => {
  const clock = dayjs(clockTime, ['HH:mm:ss', 'HH:mm']);
  const end = dayjs(workEndTime, 'HH:mm:ss');
  if (!clock.isValid() || !end.isValid() || !clock.isBefore(end)) {
    return { statusOut: '正常' };
  }
  if (!checkIsWorkDay(dateStr)) {
    return { statusOut: '正常' };
  }
  if (hasApprovedLeaveOnDate(employeeId, dateStr)) {
    return { statusOut: '正常' };
  }
  if (hasApprovedEarlyLeaveOnDate(employeeId, dateStr)) {
    return { statusOut: '已审批早退' };
  }
  return { statusOut: '早退' };
};

/** 综合状态：仅 status_in 与 status_out 均为正常时，当日 status 为正常 */
const mergeAttendanceStatus = (statusIn, statusOut) => {
  if (statusOut === '已审批早退') return '已审批早退';
  if (statusIn === '迟到') return '迟到';
  if (statusOut === '早退' || statusOut === '异常早退') return '早退';
  if (statusIn === '正常' && statusOut === '正常') return '正常';
  if (statusIn && !statusOut) return statusIn;
  if (!statusIn && statusOut) return statusOut;
  return statusIn || statusOut || '未打卡';
};

const applyClockInStatus = (clockTime, workStartTime, gracePeriodMinutes, existingStatusOut) => {
  const { statusIn } = resolveClockInStatus(clockTime, workStartTime, gracePeriodMinutes);
  const status = mergeAttendanceStatus(statusIn, existingStatusOut || null);
  return { statusIn, status };
};

const applyClockOutStatus = (employeeId, dateStr, clockTime, workEndTime, statusIn) => {
  const { statusOut } = resolveClockOutStatus(employeeId, dateStr, clockTime, workEndTime);
  const status = mergeAttendanceStatus(statusIn || null, statusOut);
  return { statusOut, status };
};

/**
 * 统一打卡写入：根据真实打卡时间动态推导 status_in / status_out / status
 */
const processAttendancePunch = (employeeId, punchType, punchInput = {}) => {
  if (isEmployeeAttendanceExemptById(employeeId)) {
    return {
      success: true,
      message: '当前员工处于休假/产假状态，免打卡',
      record: {
        employee_id: employeeId,
        status: '请假',
        attendanceExempt: true,
      },
    };
  }

  const { date, time } = resolvePunchMoment(punchInput);

  if (isHolidayDate(date)) {
    return { success: true, message: '节假日无需打卡', record: null };
  }

  const existingRecord = db
    .prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?')
    .get(employeeId, date);
  const { workStartTime, workEndTime, gracePeriodMinutes } = getEmployeeWorkSchedule(employeeId);

  if (punchType === 'out') {
    if (!existingRecord?.clock_in) {
      const error = new Error('请先完成上班打卡');
      error.statusCode = 400;
      throw error;
    }
    const { statusOut, status } = applyClockOutStatus(
      employeeId,
      date,
      time,
      workEndTime,
      existingRecord.status_in,
    );
    db.prepare('UPDATE attendance SET clock_out = ?, status_out = ?, status = ? WHERE id = ?').run(
      time,
      statusOut,
      status,
      existingRecord.id,
    );
    const record = { ...existingRecord, clock_out: time, status_out: statusOut, status };
    return { success: true, message: '下班打卡成功', record };
  }

  const { statusIn, status } = applyClockInStatus(
    time,
    workStartTime,
    gracePeriodMinutes,
    existingRecord?.status_out,
  );

  if (existingRecord) {
    db.prepare('UPDATE attendance SET clock_in = ?, status_in = ?, status = ? WHERE id = ?').run(
      time,
      statusIn,
      status,
      existingRecord.id,
    );
    const record = { ...existingRecord, clock_in: time, status_in: statusIn, status };
    return { success: true, message: '上班打卡成功', record };
  }

  const result = db
    .prepare(
      'INSERT INTO attendance (employee_id, date, clock_in, status_in, status) VALUES (?, ?, ?, ?, ?)',
    )
    .run(employeeId, date, time, statusIn, status);
  const record = {
    id: result.lastInsertRowid,
    employee_id: employeeId,
    date,
    clock_in: time,
    clock_out: null,
    status_in: statusIn,
    status,
    status_out: null,
  };
  return { success: true, message: '上班打卡成功', record };
};

/** 本月已批准加班费（cash）汇总，节假日加班按双倍系数 */
const getMonthApprovedOvertimeCash = (employeeId, monthStr) => {
  const month = monthStr || dayjs().format('YYYY-MM');
  const start = `${month}-01`;
  const end = dayjs(start).endOf('month').format('YYYY-MM-DD');
  const rows = db.prepare(`
    SELECT date, duration
    FROM overtime_requests
    WHERE employee_id = ?
      AND status = 'approved'
      AND type = 'cash'
      AND DATE(date) BETWEEN DATE(?) AND DATE(?)
  `).all(employeeId, start, end);
  const payroll = getPayrollSettings();
  let hours = 0;
  let pay = 0;
  let holidayHours = 0;
  rows.forEach((row) => {
    const h = Number(row.duration || 0);
    const mult = getOvertimeRateMultiplier(row.date);
    hours += h;
    if (mult > 1) holidayHours += h;
    pay += h * payroll.overtimeHourlyRate * mult;
  });
  hours = Math.round(hours * 10) / 10;
  holidayHours = Math.round(holidayHours * 10) / 10;
  pay = Math.round(pay);
  return {
    hours,
    pay,
    holidayHours,
    hourlyRate: payroll.overtimeHourlyRate,
    holidayMultiplier: payroll.holidayOvertimeMultiplier,
  };
};

/** 本月已批准加班总时长（含调休与加班费） */
const getMonthApprovedOvertimeHours = (employeeId, monthStr) => {
  const month = monthStr || dayjs().format('YYYY-MM');
  const start = `${month}-01`;
  const end = dayjs(start).endOf('month').format('YYYY-MM-DD');
  const row = db.prepare(`
    SELECT COALESCE(SUM(duration), 0) AS hours
    FROM overtime_requests
    WHERE employee_id = ?
      AND status = 'approved'
      AND DATE(date) BETWEEN DATE(?) AND DATE(?)
  `).get(employeeId, start, end);
  return Math.round(Number(row?.hours || 0) * 10) / 10;
};

/** 调休假池累加（total_days 存小时数） */
const addFlexLeaveBalanceHours = (employeeId, hours, year) => {
  db.prepare(`
    INSERT INTO leave_balances (employee_id, year, leave_type, total_days, used_days)
    VALUES (?, ?, '调休', ?, 0)
    ON CONFLICT(employee_id, year, leave_type) DO UPDATE SET
      total_days = total_days + excluded.total_days
  `).run(employeeId, year, hours);
};

const getFlexLeaveBalanceHours = (employeeId, year) => {
  const row = db.prepare(`
    SELECT total_days, used_days FROM leave_balances
    WHERE employee_id = ? AND year = ? AND leave_type = '调休'
  `).get(employeeId, year);
  if (!row) return { total: 0, used: 0, remaining: 0 };
  const total = Number(row.total_days || 0);
  const used = Number(row.used_days || 0);
  return { total, used, remaining: Math.max(0, total - used) };
};

const initDefaultShifts = () => {
  const countRow = db.prepare('SELECT COUNT(*) as count FROM shifts').get();
  if (countRow.count === 0) {
    const insert = db.prepare('INSERT INTO shifts (name, start_time, end_time, grace_period_minutes) VALUES (?, ?, ?, ?)');
    insert.run('标准班', '09:00:00', '18:00:00', 10);
    insert.run('早班', '08:30:00', '17:30:00', 10);
  }
};
initDefaultShifts();

const getEmployeeShift = (employeeId) => {
  const row = db.prepare(`
    SELECT s.id, s.name, s.start_time, s.end_time, s.grace_period_minutes
    FROM employee_shifts es
    JOIN shifts s ON s.id = es.shift_id
    WHERE es.employee_id = ?
    LIMIT 1
  `).get(employeeId);
  return row || null;
};

ensureHolidayCalendarsTable(db);

/** 统一工作日判定：查询 holiday_calendars，废除硬编码数组 */
const checkIsWorkDay = (dateString) => checkIsWorkDayFromDb(db, dateString);

const getHolidayDisplayLabel = (dateString) => getCalendarDisplayLabel(db, dateString);

const isHolidayOvertimeDate = (dateString) => !checkIsWorkDay(dateString);

const getOvertimeRateMultiplier = (dateString) =>
  isHolidayOvertimeDate(dateString) ? getPayrollSettings().holidayOvertimeMultiplier : 1;

/** 兼容旧逻辑：非工作日（含法定节假日与周末） */
const isHolidayDate = (dateStr) => !checkIsWorkDay(dateStr);

const resolveAttendanceDisplayStatus = (dateStr, employeeId, attendanceRow) => {
  const leaveExemptStatus = resolveLeaveExemptDisplayStatus(employeeId, dateStr);
  if (leaveExemptStatus) return leaveExemptStatus;
  if (hasApprovedLeaveOnDate(employeeId, dateStr)) return '已准假';
  if (attendanceRow?.id) return attendanceRow.status || '未打卡';
  if (!checkIsWorkDay(dateStr)) return '放假';
  return '未打卡';
};

const buildWorkdayMap = (fromDate, toDate) => buildWorkdayMapFromDb(db, fromDate, toDate);

/**
 * 按月遍历每一天（截断至今天），汇总迟到/缺勤/异常早退扣款指标
 */
const summarizeMonthlyAttendanceCharges = (employeeId, monthStr, records, workEndTime, today = dayjs()) => {
  if (isEmployeeAttendanceExemptById(employeeId)) {
    return { lateCount: 0, absenceCount: 0, earlyLeaveCount: 0, payrollEndKey: getPayrollPeriodEnd(monthStr, today).format('YYYY-MM-DD') };
  }

  const safeRecords = Array.isArray(records) ? records : [];
  const start = `${monthStr}-01`;
  const payrollEnd = getPayrollPeriodEnd(monthStr, today);
  const payrollEndKey = payrollEnd.format('YYYY-MM-DD');
  const recordByDate = new Map();
  safeRecords.forEach((row) => {
    if (!row?.date) return;
    const key = dayjs(row.date).format('YYYY-MM-DD');
    if (!dayjs(key).isValid()) return;
    if (isPayrollCountableDate(key, today)) {
      recordByDate.set(key, row);
    }
  });

  let lateCount = 0;
  let absenceCount = 0;
  let earlyLeaveCount = 0;

  let cursor = dayjs(start).startOf('day');
  while (cursor.isBefore(payrollEnd) || cursor.isSame(payrollEnd, 'day')) {
    const loopDate = cursor.format('YYYY-MM-DD');
    if (isStrictlyFutureDate(loopDate, today)) break;

    const record = recordByDate.get(loopDate);
    const appealApproved =
      !!record &&
      (record.status === '申诉通过' || hasApprovedAppealOnDate(employeeId, loopDate));
    const appealExempt = hasApprovedAppealOnDate(employeeId, loopDate);

    if (checkIsWorkDay(loopDate) && !hasApprovedLeaveOnDate(employeeId, loopDate)) {
      if (record) {
        if (
          !appealApproved &&
          (record.status === '迟到' || record.status_in === '迟到')
        ) {
          lateCount += 1;
        }
        if (
          !appealApproved &&
          record.status === '未打卡' &&
          !record.clock_in
        ) {
          absenceCount += 1;
        }
      } else if (!appealExempt) {
        // 工作日无任何考勤行，与日历「未打卡」展示一致，应计入缺勤
        absenceCount += 1;
      }
    }

    if (record && isChargeableAbnormalEarlyLeave(employeeId, record, workEndTime, today)) {
      earlyLeaveCount += 1;
    }

    cursor = cursor.add(1, 'day');
    if (cursor.isAfter(payrollEnd, 'day')) break;
  }

  return { lateCount, absenceCount, earlyLeaveCount, payrollEndKey };
};

const fetchMonthAttendanceRecords = (employeeId, monthStr, today = dayjs()) => {
  const start = `${monthStr}-01`;
  const payrollEndKey = getPayrollPeriodEnd(monthStr, today).format('YYYY-MM-DD');
  return db.prepare(`
    SELECT date, clock_in, clock_out, status, status_in, status_out
    FROM attendance
    WHERE employee_id = ? AND DATE(date) BETWEEN DATE(?) AND DATE(?)
    ORDER BY date ASC
  `).all(employeeId, start, payrollEndKey);
};

/** 当月已批准请假的工作日天数（计入请假扣款） */
const countApprovedLeaveWorkdaysInMonth = (employeeId, monthStr, today = dayjs()) => {
  const start = `${monthStr}-01`;
  const payrollEndKey = getPayrollPeriodEnd(monthStr, today).format('YYYY-MM-DD');
  const rows = db.prepare(`
    SELECT start_date, end_date FROM leave_requests
    WHERE employee_id = ? AND status = 'approved'
      AND start_date <= ? AND end_date >= ?
  `).all(employeeId, payrollEndKey, start);

  let days = 0;
  rows.forEach((leave) => {
    const overlapStart = leave.start_date < start ? start : leave.start_date;
    const overlapEnd = leave.end_date > payrollEndKey ? payrollEndKey : leave.end_date;
    let cursor = dayjs(overlapStart);
    const end = dayjs(overlapEnd);
    while (cursor.isBefore(end) || cursor.isSame(end, 'day')) {
      if (checkIsWorkDay(cursor.format('YYYY-MM-DD'))) days += 1;
      cursor = cursor.add(1, 'day');
    }
  });
  return days;
};

const isMonthCompleteForPayroll = (monthStr, today = dayjs()) => {
  const monthEnd = dayjs(`${monthStr}-01`).endOf('month');
  return !today.isBefore(monthEnd, 'day');
};

/** 全月满勤：无迟到/缺勤/异常早退，且当月无已批准请假 */
const isMonthFullAttendance = (employeeId, monthStr, today = dayjs()) => {
  if (isEmployeeAttendanceExemptById(employeeId)) return false;
  if (!isMonthCompleteForPayroll(monthStr, today)) return false;

  const shift = getEmployeeShift(employeeId);
  const endTime = shift?.end_time || getAttendanceRules().workEndTime;
  const records = fetchMonthAttendanceRecords(employeeId, monthStr, today);
  const { lateCount, absenceCount, earlyLeaveCount } = summarizeMonthlyAttendanceCharges(
    employeeId,
    monthStr,
    records,
    endTime,
    today,
  );
  if (lateCount > 0 || absenceCount > 0 || earlyLeaveCount > 0) return false;
  return countApprovedLeaveWorkdaysInMonth(employeeId, monthStr, today) === 0;
};

/** 连续满勤月数（含当月），仅当月本身也满勤时计数 */
const countConsecutiveFullAttendanceMonths = (employeeId, monthStr, today = dayjs()) => {
  if (!isMonthFullAttendance(employeeId, monthStr, today)) return 0;

  let streak = 1;
  let cursor = dayjs(`${monthStr}-01`).subtract(1, 'month');
  while (cursor.isValid()) {
    const prevMonth = cursor.format('YYYY-MM');
    if (!isMonthCompleteForPayroll(prevMonth, today)) break;
    if (!isMonthFullAttendance(employeeId, prevMonth, today)) break;
    streak += 1;
    cursor = cursor.subtract(1, 'month');
  }
  return streak;
};

const calculateFullAttendanceBonus = (employeeId, monthStr, payroll, today = dayjs()) => {
  const consecutiveMonths = countConsecutiveFullAttendanceMonths(employeeId, monthStr, today);
  if (consecutiveMonths <= 0) {
    return { bonus: 0, consecutiveMonths: 0, isFullAttendance: false };
  }
  const bonus = Math.min(
    payroll.fullAttendanceBonusCap,
    payroll.fullAttendanceBonusBase +
      (consecutiveMonths - 1) * payroll.fullAttendanceConsecutiveBonus,
  );
  return { bonus, consecutiveMonths, isFullAttendance: true };
};

const buildPayrollExplanationLines = (breakdown) => {
  const { payroll } = breakdown;
  const lines = [
    `基本工资 ¥${breakdown.baseSalary.toLocaleString()}`,
  ];

  if (breakdown.overtimePay > 0) {
    lines.push(
      `+ 已批准加班费（${breakdown.overtimeHours}h × ¥${payroll.overtimeHourlyRate}/h）= ¥${breakdown.overtimePay.toLocaleString()}`,
    );
  }

  if (breakdown.fullAttendanceBonus > 0) {
    lines.push(
      `+ 满勤奖励（连续 ${breakdown.fullAttendanceConsecutiveMonths} 个月满勤）= ¥${breakdown.fullAttendanceBonus.toLocaleString()}`,
    );
  } else if (!isMonthCompleteForPayroll(breakdown.month, breakdown.today)) {
    lines.push('（当月尚未结束，满勤奖励待月末结算）');
  }

  if (breakdown.lateDeduction > 0) {
    const lateLabel =
      breakdown.chargeableLates < breakdown.lateCount
        ? `（${breakdown.lateCount} 次，可扣 ${breakdown.chargeableLates} 次`
        : `（${breakdown.lateCount} 次`;
    lines.push(
      `- 迟到扣款${lateLabel} × ¥${payroll.lateDeduction}）= ¥${breakdown.lateDeduction.toLocaleString()}`,
    );
  }

  if (breakdown.absenceDeduction > 0) {
    lines.push(
      `- 缺勤扣款（${breakdown.absenceCount} 次 × ¥${payroll.absenceDeduction}）= ¥${breakdown.absenceDeduction.toLocaleString()}`,
    );
  }

  if (breakdown.earlyLeaveDeduction > 0) {
    lines.push(
      `- 异常早退扣款（${breakdown.earlyLeaveCount} 次 × ¥${payroll.earlyLeaveDeduction}）= ¥${breakdown.earlyLeaveDeduction.toLocaleString()}`,
    );
  }

  if (breakdown.leaveDeduction > 0) {
    lines.push(
      `- 请假扣款（${breakdown.leaveDays} 天 × ¥${payroll.leaveDeductionPerDay}）= ¥${breakdown.leaveDeduction.toLocaleString()}`,
    );
  }

  lines.push(`= 本月预计收入 ¥${breakdown.estimatedIncome.toLocaleString()}`);
  return lines;
};

/** 统一月度薪资拆解（Dashboard / 快照 / 月度报表共用） */
const computeMonthlyPayrollBreakdown = (employeeId, monthStr, today = dayjs()) => {
  const payroll = getPayrollSettings();
  const month = monthStr || dayjs().format('YYYY-MM');
  const employee = db.prepare('SELECT base_salary FROM employees WHERE id = ?').get(employeeId);
  const baseSalary = Number(employee?.base_salary ?? payroll.defaultBaseSalary);

  const shift = getEmployeeShift(employeeId);
  const endTime = shift?.end_time || getAttendanceRules().workEndTime;
  const records = fetchMonthAttendanceRecords(employeeId, month, today);
  const { lateCount, absenceCount, earlyLeaveCount } = summarizeMonthlyAttendanceCharges(
    employeeId,
    month,
    records,
    endTime,
    today,
  );

  const leaveDays = countApprovedLeaveWorkdaysInMonth(employeeId, month, today);
  const chargeableLates = Math.max(0, lateCount - payroll.monthlyLateExemptionQuota);
  const lateDeduction = chargeableLates * payroll.lateDeduction;
  const absenceDeduction = absenceCount * payroll.absenceDeduction;
  const earlyLeaveDeduction = earlyLeaveCount * payroll.earlyLeaveDeduction;
  const leaveDeduction = leaveDays * payroll.leaveDeductionPerDay;

  const { bonus: fullAttendanceBonus, consecutiveMonths: fullAttendanceConsecutiveMonths, isFullAttendance } =
    calculateFullAttendanceBonus(employeeId, month, payroll, today);

  const approvedCashOvertime = getMonthApprovedOvertimeCash(employeeId, month);
  const overtimePay = approvedCashOvertime.pay;
  const overtimeHours = approvedCashOvertime.hours;
  const totalDeductions = lateDeduction + absenceDeduction + earlyLeaveDeduction + leaveDeduction;
  const estimatedIncome = Math.max(
    0,
    baseSalary + overtimePay + fullAttendanceBonus - totalDeductions,
  );

  const breakdown = {
    month,
    today,
    payroll,
    baseSalary,
    lateCount,
    chargeableLates,
    lateDeduction,
    absenceCount,
    absenceDeduction,
    earlyLeaveCount,
    earlyLeaveDeduction,
    leaveDays,
    leaveDeduction,
    fullAttendanceBonus,
    fullAttendanceConsecutiveMonths,
    isFullAttendance,
    overtimeHours,
    overtimePay,
    approvedOvertimeHours: overtimeHours,
    totalDeductions,
    estimatedIncome,
  };

  breakdown.explanation = buildPayrollExplanationLines(breakdown);
  return breakdown;
};

const countWeekdaysInRange = (startDate, endDate) => {
  let count = 0;
  let cursor = dayjs(startDate);
  const end = dayjs(endDate);
  while (cursor.isBefore(end) || cursor.isSame(end, 'day')) {
    const dateStr = cursor.format('YYYY-MM-DD');
    if (checkIsWorkDay(dateStr)) count += 1;
    cursor = cursor.add(1, 'day');
  }
  return count;
};

const mapLeaveTypeToDbType = (leaveType) => {
  const raw = String(leaveType || '').trim();
  if (raw.includes('年假')) return '年假';
  if (raw.includes('病')) return '病假';
  if (raw.includes('孕') || raw.includes('产')) return '孕假';
  return '事假';
};

const mapLeaveTypeToEmployeeStatus = (leaveType) => {
  const raw = String(leaveType || '').trim();
  if (raw.includes('孕') || raw.includes('产')) return EMPLOYEE_STATUS.PREGNANT;
  return EMPLOYEE_STATUS.ON_LEAVE;
};

const getUsedAnnualLeaveDays = (employeeId, year = dayjs().year()) => {
  const rows = db.prepare(`
    SELECT start_date, end_date FROM leave_requests
    WHERE employee_id = ? AND status = 'approved' AND type = '年假'
      AND strftime('%Y', start_date) = ?
  `).all(employeeId, String(year));
  return rows.reduce((sum, row) => sum + countWeekdaysInRange(row.start_date, row.end_date), 0);
};

/** 当年已批准休假总工作日天数（含各类假别） */
const getTotalUsedLeaveDays = (employeeId, year = dayjs().year()) => {
  const rows = db.prepare(`
    SELECT start_date, end_date FROM leave_requests
    WHERE employee_id = ? AND status = 'approved'
      AND strftime('%Y', start_date) = ?
  `).all(employeeId, String(year));
  return rows.reduce((sum, row) => sum + countWeekdaysInRange(row.start_date, row.end_date), 0);
};

const getEmployeeStatusLabel = (status) => {
  if (status === EMPLOYEE_STATUS.PREGNANT) return '怀孕(产假中)';
  if (status === EMPLOYEE_STATUS.ON_LEAVE) return '休假中';
  return '正常';
};

/** 员工个人中心数据聚合：薪资预估、弹性豁免、纪念日 */
const buildEmployeeDashboardInsights = (employeeId, monthStr) => {
  const employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId);
  if (!employee) {
    const error = new Error('员工不存在');
    error.statusCode = 404;
    throw error;
  }

  const payroll = getPayrollSettings();
  const month = monthStr || dayjs().format('YYYY-MM');
  const today = dayjs();
  const shift = getEmployeeShift(employeeId);
  const endTime = shift?.end_time || getAttendanceRules().workEndTime;
  const flexBalance = getFlexLeaveBalanceHours(employeeId, dayjs(month).year());

  const breakdown = computeMonthlyPayrollBreakdown(employeeId, month, today);
  const {
    baseSalary,
    lateCount,
    chargeableLates,
    lateDeduction,
    absenceCount,
    absenceDeduction,
    earlyLeaveCount,
    earlyLeaveDeduction,
    leaveDays,
    leaveDeduction,
    fullAttendanceBonus,
    fullAttendanceConsecutiveMonths,
    isFullAttendance,
    overtimeHours,
    overtimePay,
    estimatedIncome,
    explanation,
  } = breakdown;

  const exemptionQuota = payroll.monthlyLateExemptionQuota;
  const exemptionUsed = Math.min(lateCount, exemptionQuota);
  const exemptionRemaining = Math.max(0, exemptionQuota - lateCount);

  const birthdayStr = employee.birthday ? String(employee.birthday) : '';
  const isBirthday = birthdayStr
    ? dayjs(birthdayStr.length === 5 ? `${today.year()}-${birthdayStr}` : birthdayStr).format('MM-DD') === today.format('MM-DD')
    : false;

  const hireDate = dayjs(employee.hire_date);
  const isWorkAnniversary = hireDate.isValid()
    && hireDate.format('MM-DD') === today.format('MM-DD')
    && hireDate.year() < today.year();
  const yearsOfService = isWorkAnniversary ? today.year() - hireDate.year() : 0;

  let celebrationMessage = null;
  let celebrationType = null;
  if (isBirthday && isWorkAnniversary) {
    celebrationType = 'both';
    celebrationMessage = `生日快乐，也祝你入职 ${yearsOfService} 周年快乐！愿新一岁，万事可期。`;
  } else if (isBirthday) {
    celebrationType = 'birthday';
    celebrationMessage = '生日快乐！愿你所遇皆温柔，所得皆欢喜。';
  } else if (isWorkAnniversary) {
    celebrationType = 'anniversary';
    celebrationMessage = `入职 ${yearsOfService} 周年快乐！感谢一路相伴，未来继续同行。`;
  }

  return {
    month,
    employeeName: employee.name,
    gender: normalizeEmployeeGender(employee.gender),
    employeeStatus: employee.status || EMPLOYEE_STATUS.NORMAL,
    attendanceExempt: isEmployeeAttendanceExempt(employee.status || EMPLOYEE_STATUS.NORMAL),
    ...(() => {
      const prior = employee.prior_work_years ?? 0;
      const { totalWorkYears, annualLeaveTotal } = calculateAnnualLeave(employee.hire_date, prior);
      const annualLeaveUsed = getUsedAnnualLeaveDays(employeeId, dayjs(month).year());
      const annualLeaveRemaining = Math.max(0, annualLeaveTotal - annualLeaveUsed);
      return { totalWorkYears, annualLeaveTotal, annualLeaveUsed, annualLeaveRemaining };
    })(),
    activeLeave: (() => {
      const row = db.prepare(`
        SELECT start_date, end_date, type FROM leave_requests
        WHERE employee_id = ? AND status = 'approved'
        ORDER BY start_date DESC
        LIMIT 1
      `).get(employeeId);
      if (!row) return null;
      return {
        startDate: dayjs(row.start_date).format('YYYY-MM-DD'),
        endDate: dayjs(row.end_date).format('YYYY-MM-DD'),
        leaveType: row.type,
      };
    })(),
    salaryEstimate: {
      baseSalary,
      overtimeHours,
      overtimeHourlyRate: payroll.overtimeHourlyRate,
      overtimePay,
      lateCount,
      chargeableLates,
      lateDeduction,
      absenceCount,
      absenceDeduction,
      earlyLeaveCount,
      earlyLeaveDeduction,
      leaveDays,
      leaveDeduction,
      fullAttendanceBonus,
      fullAttendanceConsecutiveMonths,
      isFullAttendance,
      estimatedIncome,
      approvedOvertimeHours: overtimeHours,
      flexLeaveHoursRemaining: flexBalance.remaining,
      explanation,
    },
    flexibleTime: {
      shiftName: shift?.name || '默认班次',
      gracePeriodMinutes: Number(shift?.grace_period_minutes ?? 0),
      shiftStartTime: shift?.start_time || getAttendanceRules().workStartTime,
      shiftEndTime: endTime,
      exemptionQuota,
      exemptionUsed,
      exemptionRemaining,
      lateCountThisMonth: lateCount,
      progressPercent: exemptionQuota > 0 ? Math.round((exemptionRemaining / exemptionQuota) * 100) : 0,
    },
    celebrations: {
      isBirthday,
      isWorkAnniversary,
      yearsOfService,
      celebrationType,
      message: celebrationMessage,
    },
  };
};

const mapPayrollSnapshotRow = (row) => ({
  employeeId: row.employee_id,
  month: row.month,
  baseSalary: Number(row.base_salary),
  estimatedIncome: Number(row.estimated_income),
  lateDeduction: Number(row.late_deduction),
  absenceDeduction: Number(row.absence_deduction),
  earlyLeaveDeduction: Number(row.early_leave_deduction),
  leaveDeduction: Number(row.leave_deduction || 0),
  fullAttendanceBonus: Number(row.full_attendance_bonus || 0),
  abnormalDays: Number(row.abnormal_days),
  cacheKey: `payroll:${row.employee_id}:${row.month}`,
});

/** 查询历史月份薪资：按最新考勤重算并 upsert 快照（避免陈旧缺勤天数） */
const getOrCreatePayrollSnapshot = (employeeId, monthStr) => {
  const month = String(monthStr || dayjs().format('YYYY-MM'));
  const breakdown = computeMonthlyPayrollBreakdown(employeeId, month, dayjs());
  const abnormalDays =
    Number(breakdown.chargeableLates || 0) +
    Number(breakdown.absenceCount || 0) +
    Number(breakdown.earlyLeaveCount || 0) +
    Number(breakdown.leaveDays || 0);

  db.prepare(`
    INSERT INTO payroll_snapshots (
      employee_id, month, base_salary, estimated_income,
      late_deduction, absence_deduction, early_leave_deduction,
      leave_deduction, full_attendance_bonus, abnormal_days
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(employee_id, month) DO UPDATE SET
      base_salary = excluded.base_salary,
      estimated_income = excluded.estimated_income,
      late_deduction = excluded.late_deduction,
      absence_deduction = excluded.absence_deduction,
      early_leave_deduction = excluded.early_leave_deduction,
      leave_deduction = excluded.leave_deduction,
      full_attendance_bonus = excluded.full_attendance_bonus,
      abnormal_days = excluded.abnormal_days
  `).run(
    employeeId,
    month,
    breakdown.baseSalary,
    breakdown.estimatedIncome,
    breakdown.lateDeduction,
    breakdown.absenceDeduction,
    breakdown.earlyLeaveDeduction,
    breakdown.leaveDeduction,
    breakdown.fullAttendanceBonus,
    abnormalDays,
  );

  return {
    source: 'calculated',
    cacheHit: false,
    employeeId,
    month,
    baseSalary: breakdown.baseSalary,
    estimatedIncome: breakdown.estimatedIncome,
    lateDeduction: breakdown.lateDeduction,
    absenceDeduction: breakdown.absenceDeduction,
    earlyLeaveDeduction: breakdown.earlyLeaveDeduction,
    leaveDeduction: breakdown.leaveDeduction,
    fullAttendanceBonus: breakdown.fullAttendanceBonus,
    fullAttendanceConsecutiveMonths: breakdown.fullAttendanceConsecutiveMonths,
    isFullAttendance: breakdown.isFullAttendance,
    leaveDays: breakdown.leaveDays,
    absenceCount: breakdown.absenceCount,
    lateCount: breakdown.lateCount,
    chargeableLates: breakdown.chargeableLates,
    abnormalDays,
    cacheKey: `payroll:${employeeId}:${month}`,
  };
};

/** 报表截止日：当月月末与今天取较早者（不依赖 dayjs.min 插件） */
const getReportPeriodEndDay = (monthEndDateStr) => {
  const today = dayjs().startOf('day');
  const monthEnd = dayjs(monthEndDateStr).startOf('day');
  if (!monthEnd.isValid()) return today;
  return today.isAfter(monthEnd) ? monthEnd : today;
};

const isValidReportMonth = (monthStr) => {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return false;
  const monthPart = parseInt(monthStr.split('-')[1], 10);
  return monthPart >= 1 && monthPart <= 12 && dayjs(`${monthStr}-01`).isValid();
};

const resolveReportMonth = (query = {}) => {
  const rawMonth = String(query.month || '').trim();
  if (isValidReportMonth(rawMonth)) {
    return rawMonth;
  }

  const targetYear = parseInt(String(query.year || ''), 10) || dayjs().year();
  const monthNumRaw = query.monthNum ?? query.month;
  const monthNumStr = String(monthNumRaw ?? '').trim();
  const monthNum = monthNumStr.includes('-')
    ? parseInt(monthNumStr.split('-')[1], 10)
    : parseInt(monthNumStr, 10);

  if (targetYear >= 2000 && monthNum >= 1 && monthNum <= 12) {
    const queryMonth = `${targetYear}-${String(monthNum).padStart(2, '0')}`;
    if (isValidReportMonth(queryMonth)) {
      return queryMonth;
    }
  }

  return dayjs().format('YYYY-MM');
};

const formatMonthlyReportFilename = (month, department = '') => {
  const [targetYear, targetMonthStr] = month.split('-');
  const fileName = `${targetYear}年${targetMonthStr}月考勤表.xlsx`;
  return department ? `${targetYear}年${targetMonthStr}月考勤表_${department}.xlsx` : fileName;
};

const countApprovedEarlyLeaveDaysInMonth = (employeeId, month, attendanceRows) => {
  const safeRows = Array.isArray(attendanceRows) ? attendanceRows : [];
  const start = `${month}-01`;
  const end = dayjs(start).endOf('month').format('YYYY-MM-DD');
  const dates = new Set();
  safeRows.forEach((row) => {
    if (!row?.date) return;
    const key = dayjs(row.date).format('YYYY-MM-DD');
    if (!dayjs(key).isValid()) return;
    if (row.status === '已审批早退' || row.status_out === '已审批早退') {
      dates.add(key);
    }
  });
  const approvedRequests = db.prepare(`
    SELECT date FROM early_leave_requests
    WHERE employee_id = ? AND status = 'approved' AND DATE(date) BETWEEN DATE(?) AND DATE(?)
  `).all(employeeId, start, end);
  approvedRequests.forEach((row) => dates.add(dayjs(row.date).format('YYYY-MM-DD')));
  return dates.size;
};

const buildEmptySettlementRow = (emp, payroll, expectedDays) => ({
  employeeId: emp.id,
  name: emp.name || '',
  department: emp.department || '',
  position: emp.position || '',
  baseSalary: Number(emp.base_salary ?? payroll.defaultBaseSalary),
  expectedDays,
  actualDays: 0,
  leavePersonal: 0,
  leaveSick: 0,
  leaveAnnual: 0,
  lateCount: 0,
  lateDeduction: 0,
  earlyLeaveCount: 0,
  approvedEarlyLeaveDays: 0,
  earlyLeaveDeduction: 0,
  leaveDays: 0,
  leaveDeduction: 0,
  fullAttendanceBonus: 0,
  absenceCount: 0,
  absenceDeduction: 0,
  totalAttendanceDeduction: 0,
  monthOvertimeHours: 0,
  overtimeSubsidy: 0,
  holidayOvertimeHours: 0,
  estimatedNetIncome: Number(emp.base_salary ?? payroll.defaultBaseSalary),
  suggestedDeduction: 0,
});

const buildMonthlySettlementRows = (month, department = '') => {
  const payroll = getPayrollSettings();
  const start = `${month}-01`;
  const end = dayjs(start).endOf('month').format('YYYY-MM-DD');
  const expectedDays = countWeekdaysInRange(start, end);
  const reportToday = getReportPeriodEndDay(end);

  let employeeSql = `SELECT id, name, department, position, base_salary FROM employees WHERE ${EMPLOYEE_ONLY_WHERE}`;
  const params = [];
  if (department) {
    employeeSql += ' AND department = ?';
    params.push(department);
  }
  employeeSql += ' ORDER BY department, name';
  const employees = db.prepare(employeeSql).all(...params);

  return employees.map((emp) => {
    try {
    const payrollEndKey = getPayrollPeriodEnd(month, reportToday).format('YYYY-MM-DD');
    const attendanceRows =
      db
        .prepare(`
      SELECT date, status, status_in, status_out, clock_in, clock_out
      FROM attendance
      WHERE employee_id = ? AND DATE(date) BETWEEN DATE(?) AND DATE(?)
    `)
        .all(emp.id, start, payrollEndKey) || [];
    const safeAttendanceRows = Array.isArray(attendanceRows) ? attendanceRows : [];

    const leaveRows = db.prepare(`
      SELECT type, start_date, end_date
      FROM leave_requests
      WHERE employee_id = ? AND status = 'approved'
        AND start_date <= ? AND end_date >= ?
    `).all(emp.id, end, start);

    const leaveByType = { 事假: 0, 病假: 0, 年假: 0 };
    leaveRows.forEach((leave) => {
      const overlapStart = leave.start_date < start ? start : leave.start_date;
      const overlapEnd = leave.end_date > end ? end : leave.end_date;
      let cursor = dayjs(overlapStart);
      const overlapEndDay = dayjs(overlapEnd);
      let days = 0;
      while (cursor.isBefore(overlapEndDay) || cursor.isSame(overlapEndDay, 'day')) {
        const wd = cursor.day();
        if (checkIsWorkDay(cursor.format('YYYY-MM-DD'))) days += 1;
        cursor = cursor.add(1, 'day');
      }
      if (leaveByType[leave.type] !== undefined) leaveByType[leave.type] += days;
    });

    const actualDays = safeAttendanceRows.filter((row) =>
      row &&
      (row.status === '正常' ||
        row.status === '申诉通过' ||
        row.status === '已审批早退' ||
        row.status_in === '正常' ||
        (row.clock_in && row.status !== '未打卡' && !isAbnormalEarlyLeaveStatus(row.status)))
    ).length;
    const approvedEarlyLeaveDays = countApprovedEarlyLeaveDaysInMonth(emp.id, month, safeAttendanceRows);
    const breakdown = computeMonthlyPayrollBreakdown(emp.id, month, reportToday);
    const {
      lateCount,
      lateDeduction,
      absenceCount,
      absenceDeduction,
      earlyLeaveCount,
      earlyLeaveDeduction,
      leaveDays,
      leaveDeduction,
      fullAttendanceBonus,
      totalDeductions: totalAttendanceDeduction,
      estimatedIncome: estimatedNetIncome,
      overtimeHours: monthOvertimeHours,
      overtimePay: overtimeSubsidy,
    } = breakdown;
    const baseSalary = breakdown.baseSalary;
    const cashOvertime = getMonthApprovedOvertimeCash(emp.id, month);
    const holidayOvertimeHours = cashOvertime.holidayHours;

    return {
      employeeId: emp.id,
      name: emp.name,
      department: emp.department,
      position: emp.position,
      baseSalary,
      expectedDays,
      actualDays,
      leavePersonal: leaveByType['事假'],
      leaveSick: leaveByType['病假'],
      leaveAnnual: leaveByType['年假'],
      leaveDays,
      leaveDeduction,
      lateCount,
      lateDeduction,
      earlyLeaveCount,
      approvedEarlyLeaveDays,
      earlyLeaveDeduction,
      absenceCount,
      absenceDeduction,
      fullAttendanceBonus,
      totalAttendanceDeduction,
      monthOvertimeHours,
      overtimeSubsidy,
      holidayOvertimeHours,
      estimatedNetIncome,
      suggestedDeduction: totalAttendanceDeduction,
    };
    } catch (rowError) {
      console.error(
        `[Excel Export] 员工 ${emp.id}(${emp.name}) 月度汇总失败:`,
        rowError,
      );
      return buildEmptySettlementRow(emp, payroll, expectedDays);
    }
  });
};

const buildMonthlySettlementExcel = async (month, department = '') => {
  const rows = buildMonthlySettlementRows(month, department);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '企业考勤管理系统';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('月度结转表', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  const lastCol = 'W';
  sheet.mergeCells(`A1:${lastCol}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = `${month} 员工考勤汇总报表`;
  titleCell.font = { size: 16, bold: true, color: { argb: 'FF1F3864' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 32;

  sheet.mergeCells(`A2:${lastCol}2`);
  const subCell = sheet.getCell('A2');
  subCell.value = `生成时间：${dayjs().format('YYYY-MM-DD HH:mm:ss')}  ${department ? `部门：${department}` : '全公司'}`;
  subCell.font = { size: 10, color: { argb: 'FF666666' } };
  subCell.alignment = { horizontal: 'center' };

  const headers = [
    '序号',
    '工号',
    '姓名',
    '部门',
    '职位',
    '应出勤(天)',
    '实出勤(天)',
    '事假(天)',
    '病假(天)',
    '年假(天)',
    '迟到(次)',
    '迟到扣款(元)',
    '异常早退(次)',
    '已审批早退(次)',
    '早退扣款(元)',
    '漏卡/缺勤(次)',
    '缺勤扣款(元)',
    '请假(天)',
    '请假扣款(元)',
    '已批准加班(h)',
    '加班费(元)',
    '满勤奖励(元)',
    '考勤扣款合计(元)',
    '本月预计净收入(元)',
  ];
  const headerRow = sheet.getRow(3);
  headers.forEach((text, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = text;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1677FF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
      right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    };
  });
  headerRow.height = 24;

  rows.forEach((row, index) => {
    const excelRow = sheet.getRow(index + 4);
    const values = [
      index + 1,
      row.employeeId,
      row.name,
      row.department,
      row.position,
      row.expectedDays,
      row.actualDays,
      row.leavePersonal,
      row.leaveSick,
      row.leaveAnnual,
      row.lateCount,
      row.lateDeduction,
      row.earlyLeaveCount,
      row.approvedEarlyLeaveDays,
      row.earlyLeaveDeduction,
      row.absenceCount,
      row.absenceDeduction,
      row.leaveDays,
      row.leaveDeduction,
      row.monthOvertimeHours,
      row.overtimeSubsidy,
      row.fullAttendanceBonus,
      row.totalAttendanceDeduction,
      row.estimatedNetIncome,
    ];
    values.forEach((val, colIdx) => {
      const cell = excelRow.getCell(colIdx + 1);
      cell.value = val;
      cell.alignment = { horizontal: colIdx >= 4 ? 'center' : 'left', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE8E8E8' } },
        left: { style: 'thin', color: { argb: 'FFE8E8E8' } },
        bottom: { style: 'thin', color: { argb: 'FFE8E8E8' } },
        right: { style: 'thin', color: { argb: 'FFE8E8E8' } },
      };
      if (index % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F9FF' } };
      }
      if ([11, 12, 14, 15, 17, 19].includes(colIdx) && Number(val) > 0) {
        cell.font = { color: { argb: 'FFCF1322' }, bold: true };
      }
      if (colIdx === 18 && row.overtimeSubsidy > 0) {
        cell.font = { color: { argb: 'FF389E0D' }, bold: true };
      }
      if (colIdx === 20 && row.estimatedNetIncome > 0) {
        cell.font = { color: { argb: 'FF1D39C4' }, bold: true };
      }
    });
  });

  sheet.columns = [
    { width: 6 },
    { width: 8 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 12 },
    { width: 12 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 12 },
    { width: 16 },
    { width: 18 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
};

// 插入默认部门数据（如果表为空）
const checkDepartments = db.prepare('SELECT COUNT(*) as count FROM departments');
const departmentsResult = checkDepartments.get();

if (departmentsResult.count === 0) {
  const insertDefaultDepartments = db.prepare(`
    INSERT INTO departments (name)
    VALUES (?)
  `);
  
  const defaultDepartments = ['研发部', '设计部', '市场部', '销售部', '技术部'];
  
  defaultDepartments.forEach(department => {
    insertDefaultDepartments.run(department);
  });
}

// 插入默认数据（如果表为空）
const checkData = db.prepare('SELECT COUNT(*) as count FROM employees');
const result = checkData.get();

if (result.count === 0) {
  const insertDefaultData = db.prepare(`
    INSERT INTO employees (name, position, department, hire_date, password, role)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  
  const defaultEmployees = [
    ['张三', '前端工程师', '研发部', '2022-01-01', '123456', 'employee'],
    ['李四', '后端工程师', '研发部', '2021-05-15', '123456', 'employee'],
    ['王五', 'UI设计师', '设计部', '2023-03-20', '123456', 'employee']
  ];
  
  defaultEmployees.forEach(employee => {
    insertDefaultData.run(employee);
  });
}

const ensureDefaultAdmin = () => {
  const adminUser = db.prepare('SELECT id FROM employees WHERE role = \'admin\' LIMIT 1').get();
  if (!adminUser) {
    const adminInsert = db.prepare(`
      INSERT INTO employees (name, position, department, hire_date, password, role)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    adminInsert.run('管理员', '系统管理员', '管理员', '2020-01-01', '123456', 'admin');
  }
};
ensureDefaultAdmin();
purgeAdminAttendanceData();

// API 接口：用户登录
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ error: '请填写工号和密码' });
  }

  const getEmployee = db.prepare('SELECT * FROM employees WHERE CAST(id AS TEXT) = ? OR name = ?');
  const employee = getEmployee.get(String(username), String(username));
  
  if (!employee) {
    return res.status(401).json({ error: '工号或密码错误' });
  }
  
  const validPassword = String(password) === String(employee.password);
  
  if (!validPassword) {
    return res.status(401).json({ error: '工号或密码错误' });
  }
  
  const token = jwt.sign(
    { id: employee.id, username: employee.name, role: employee.role },
    jwtSecret,
    { expiresIn: '7d' }
  );
  
  const enriched = enrichEmployeeWithAnnualLeave(employee);
  res.json({
    success: true,
    token,
    user: {
      id: enriched.id,
      name: enriched.name,
      department: enriched.department,
      position: enriched.position,
      role: enriched.role,
      gender: normalizeEmployeeGender(enriched.gender),
      totalWorkYears: enriched.totalWorkYears,
      annualLeaveTotal: enriched.annualLeaveTotal,
    },
  });
});

// ========== 微信小程序：登录与微信绑定 ==========
app.get('/api/health', (req, res) => {
  res.status(200).json({ success: true, code: 200, msg: 'ok', data: { service: 'attendance-api' } });
});

/** 小程序端：业务错误统一 HTTP 200 返回（微信对 4xx 会清空 res.data） */
const mpLoginFail = (res, code, message, extra = {}) =>
  res.status(200).json({
    success: false,
    code,
    error: message,
    msg: message,
    ...extra,
  });

function resolveMpLoginPayload(req) {
  const fromQuery = req.query || {};
  let fromBody = req.body;

  if (Buffer.isBuffer(fromBody)) {
    fromBody = fromBody.toString('utf8');
  }
  if (typeof fromBody === 'string') {
    try {
      fromBody = JSON.parse(fromBody);
    } catch {
      try {
        fromBody = Object.fromEntries(new URLSearchParams(fromBody).entries());
      } catch {
        fromBody = {};
      }
    }
  }
  if (!fromBody || typeof fromBody !== 'object' || Array.isArray(fromBody)) {
    fromBody = {};
  }

  let fromRaw = {};
  if (req.rawBody) {
    try {
      fromRaw = Object.fromEntries(new URLSearchParams(req.rawBody).entries());
    } catch {
      try {
        fromRaw = JSON.parse(req.rawBody);
      } catch {
        fromRaw = {};
      }
    }
  }

  // query 优先：微信端 POST body 经常为空，参数走 URL 最稳
  return { ...fromBody, ...fromRaw, ...fromQuery };
}

app.post('/api/mp/login', async (req, res) => {
  try {
    const payload = resolveMpLoginPayload(req);
    const { username, password, code } = payload;
    console.log(
      '[mp/login] content-type=',
      req.headers['content-type'],
      'queryKeys=',
      Object.keys(req.query || {}),
      'username=',
      username,
      'hasPassword=',
      !!password,
      'hasCode=',
      !!code,
      'bodyKeys=',
      Object.keys(payload || {}),
    );

    if (!username || !password) {
      return mpLoginFail(res, 400, '请填写工号和密码', { received: payload });
    }

    const employee = db
      .prepare('SELECT * FROM employees WHERE CAST(id AS TEXT) = ? OR name = ?')
      .get(String(username), String(username));

    if (!employee) {
      return mpLoginFail(res, 401, '工号或密码错误');
    }
    if (String(password) !== String(employee.password)) {
      return mpLoginFail(res, 401, '工号或密码错误');
    }

    let wxBound = !!employee.wx_openid;
    if (code) {
      try {
        const openid = await exchangeWeixinCodeForOpenid(code);
        const occupied = db
          .prepare('SELECT id, name FROM employees WHERE wx_openid = ? AND id != ?')
          .get(openid, employee.id);
        if (occupied) {
          return mpLoginFail(
            res,
            409,
            `该微信已绑定员工「${occupied.name}」，请使用对应账号登录`,
          );
        }
        db.prepare('UPDATE employees SET wx_openid = ? WHERE id = ?').run(openid, employee.id);
        wxBound = true;
      } catch (wxError) {
        console.warn('[mp/login] 微信 code 换取 openid 失败（开发环境可忽略）:', wxError.message);
      }
    }

    const month = dayjs().format('YYYY-MM');
    const insights = buildEmployeeDashboardInsights(employee.id, month);
    const enriched = enrichEmployeeWithAnnualLeave(employee);

    const token = jwt.sign(
      { id: employee.id, username: employee.name, role: employee.role },
      jwtSecret,
      { expiresIn: '7d' },
    );

    const user = {
      id: enriched.id,
      name: enriched.name,
      department: enriched.department,
      position: enriched.position,
      role: enriched.role,
      gender: normalizeEmployeeGender(enriched.gender),
      status: enriched.status || EMPLOYEE_STATUS.NORMAL,
      wxBound,
      totalWorkYears: insights.totalWorkYears,
      annualLeaveTotal: insights.annualLeaveTotal,
      annualLeaveUsed: insights.annualLeaveUsed,
      annualLeaveRemaining: insights.annualLeaveRemaining,
      estimatedIncome: insights.salaryEstimate?.estimatedIncome ?? enriched.base_salary ?? 8000,
      activeLeave: insights.activeLeave,
    };

    res.status(200).json({
      success: true,
      code: 200,
      msg: '绑定成功',
      token,
      user,
      data: { token, user },
    });
  } catch (error) {
    console.error('Error in mp login:', error);
    mpLoginFail(res, 500, error.message || '登录失败');
  }
});

app.post('/api/mp/bind-weixin', authenticateToken, async (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ success: false, error: '未授权' });

    const { code, userId } = req.body || {};
    if (!code) return res.status(400).json({ success: false, error: '缺少微信 code' });

    const targetId = Number(userId || authUser.id);
    if (targetId !== Number(authUser.id)) {
      return res.status(403).json({ success: false, error: '只能绑定当前登录账号' });
    }

    const employee = db.prepare('SELECT id, name, wx_openid FROM employees WHERE id = ?').get(targetId);
    if (!employee) return res.status(404).json({ success: false, error: '员工不存在' });

    const openid = await exchangeWeixinCodeForOpenid(code);
    const occupied = db
      .prepare('SELECT id, name FROM employees WHERE wx_openid = ? AND id != ?')
      .get(openid, targetId);
    if (occupied) {
      return res.status(409).json({
        success: false,
        error: `该微信已绑定员工「${occupied.name}」`,
      });
    }

    db.prepare('UPDATE employees SET wx_openid = ? WHERE id = ?').run(openid, targetId);

    res.json({
      success: true,
      message: '微信绑定成功',
      wxBound: true,
      user: {
        id: employee.id,
        name: employee.name,
        wxBound: true,
      },
    });
  } catch (error) {
    console.error('Error binding weixin:', error);
    res.status(500).json({ success: false, error: error.message || '微信绑定失败' });
  }
});

app.post('/api/mp/unbind-weixin', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ success: false, error: '未授权' });

    const employee = db.prepare('SELECT id, name, wx_openid FROM employees WHERE id = ?').get(authUser.id);
    if (!employee) return res.status(404).json({ success: false, error: '员工不存在' });

    db.prepare('UPDATE employees SET wx_openid = NULL WHERE id = ?').run(authUser.id);

    res.json({
      success: true,
      message: '解绑成功',
      wxBound: false,
      user: {
        id: employee.id,
        name: employee.name,
        wxBound: false,
      },
    });
  } catch (error) {
    console.error('Error unbinding weixin:', error);
    res.status(500).json({ success: false, error: error.message || '微信解绑失败' });
  }
});

app.get('/api/employee/account-summary', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ success: false, error: '未授权' });

    const employee = db
      .prepare(
        'SELECT id, name, department, position, role, base_salary, wx_openid FROM employees WHERE id = ?',
      )
      .get(authUser.id);
    if (!employee) return res.status(404).json({ success: false, error: '员工不存在' });

    const month = String(req.query.month || dayjs().format('YYYY-MM'));
    const insights = buildEmployeeDashboardInsights(authUser.id, month);

    res.json({
      success: true,
      employee: {
        id: employee.id,
        name: employee.name,
        department: employee.department,
        position: employee.position,
        role: employee.role,
        wxBound: !!employee.wx_openid,
      },
      weixinBound: !!employee.wx_openid,
      ...insights,
    });
  } catch (error) {
    console.error('Error in account summary:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ success: false, error: error.message || '获取账户摘要失败' });
  }
});

// API 接口：获取所有员工（员工管理仅展示需考勤的普通员工，排除管理员）
app.get('/api/employees', (req, res) => {
  const { search, department } = req.query;

  const conditions = ["(role IS NULL OR role != 'admin')", "LOWER(TRIM(name)) != 'admin'"];
  const params = [];

  if (search) {
    conditions.push('name LIKE ?');
    params.push(`%${search}%`);
  }

  if (department) {
    conditions.push('department = ?');
    params.push(department);
  }

  const sql = `SELECT * FROM employees WHERE ${conditions.join(' AND ')} ORDER BY department, name`;
  const employees = db.prepare(sql).all(...params).map(enrichEmployeeWithAnnualLeave);

  res.json(employees);
});

// API 接口：获取部门列表
app.get('/api/departments', (req, res) => {
  const getDepartments = db.prepare(`
    SELECT d.name, COUNT(e.id) AS count
    FROM departments d
    LEFT JOIN employees e ON e.department = d.name AND ${EMPLOYEE_ONLY_WHERE_E}
    GROUP BY d.name
    ORDER BY d.name
  `);
  const departments = getDepartments.all();
  res.json(departments);
});

// API 接口：获取班次列表
app.get('/api/shifts', authenticateToken, requireAdmin, (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM shifts ORDER BY id DESC').all();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: '获取班次失败' });
  }
});

// API 接口：新增班次
app.post('/api/shifts', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { name, start_time, end_time, grace_period_minutes = 0 } = req.body;
    if (!name || !start_time || !end_time) {
      return res.status(400).json({ error: '参数缺失' });
    }
    const result = db.prepare('INSERT INTO shifts (name, start_time, end_time, grace_period_minutes) VALUES (?, ?, ?, ?)').run(name, start_time, end_time, grace_period_minutes);
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (error) {
    res.status(500).json({ error: '保存班次失败' });
  }
});

// API 接口：更新班次
app.put('/api/shifts/:id', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { id } = req.params;
    const { name, start_time, end_time, grace_period_minutes = 0 } = req.body;
    if (!name || !start_time || !end_time) {
      return res.status(400).json({ error: '参数缺失' });
    }
    db.prepare('UPDATE shifts SET name = ?, start_time = ?, end_time = ?, grace_period_minutes = ? WHERE id = ?').run(name, start_time, end_time, grace_period_minutes, id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: '更新班次失败' });
  }
});

// API 接口：删除班次
app.delete('/api/shifts/:id', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { id } = req.params;
    db.prepare('DELETE FROM employee_shifts WHERE shift_id = ?').run(id);
    db.prepare('DELETE FROM shifts WHERE id = ?').run(id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: '删除班次失败' });
  }
});

// API 接口：获取节假日列表
app.get('/api/holidays', authenticateToken, requireAdmin, (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM holidays ORDER BY date DESC').all();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: '获取节假日失败' });
  }
});

// API 接口：新增/更新节假日
app.post('/api/holidays', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { date, name } = req.body;
    if (!date || !name) {
      return res.status(400).json({ error: '参数缺失' });
    }
    db.prepare('INSERT INTO holidays (date, name) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET name = excluded.name').run(date, name);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: '保存节假日失败' });
  }
});

// API 接口：获取员工班次映射
app.get('/api/employee-shifts', authenticateToken, requireAdmin, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT es.employee_id, es.shift_id, e.name AS employee_name, s.name AS shift_name
      FROM employee_shifts es
      LEFT JOIN employees e ON e.id = es.employee_id
      LEFT JOIN shifts s ON s.id = es.shift_id
      ORDER BY es.employee_id DESC
    `).all();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: '获取员工班次失败' });
  }
});

// API 接口：分配员工班次
app.post('/api/employee-shifts', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { employee_id, shift_id } = req.body;
    if (!employee_id || !shift_id) {
      return res.status(400).json({ error: '参数缺失' });
    }
    db.prepare('INSERT INTO employee_shifts (employee_id, shift_id) VALUES (?, ?) ON CONFLICT(employee_id) DO UPDATE SET shift_id = excluded.shift_id').run(employee_id, shift_id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: '分配班次失败' });
  }
});

// API 接口：新增部门
app.post('/api/departments', (req, res) => {
  try {
    const { name } = req.body;
    const departmentName = (name || '').trim();

    if (!departmentName) {
      return res.status(400).json({ error: '部门名称不能为空' });
    }

    const exists = db.prepare('SELECT id FROM departments WHERE name = ?').get(departmentName);
    if (exists) {
      return res.status(409).json({ error: '部门已存在' });
    }

    db.prepare('INSERT INTO departments (name) VALUES (?)').run(departmentName);
    res.json({ success: true, message: '部门添加成功' });
  } catch (error) {
    console.error('Error adding department:', error);
    res.status(500).json({ error: '添加部门失败' });
  }
});

// API 接口：删除部门
app.delete('/api/departments/:name', (req, res) => {
  try {
    const departmentName = decodeURIComponent(req.params.name || '').trim();
    if (!departmentName) {
      return res.status(400).json({ error: '部门名称不能为空' });
    }

    const employeeCountRow = db.prepare('SELECT COUNT(*) as count FROM employees WHERE department = ?').get(departmentName);
    if ((employeeCountRow?.count || 0) > 0) {
      return res.status(409).json({ error: '该部门下仍有员工，无法删除' });
    }

    const result = db.prepare('DELETE FROM departments WHERE name = ?').run(departmentName);
    if (result.changes === 0) {
      return res.status(404).json({ error: '部门不存在' });
    }

    res.json({ success: true, message: '部门删除成功' });
  } catch (error) {
    console.error('Error deleting department:', error);
    res.status(500).json({ error: '删除部门失败' });
  }
});

/** 审批中心五类待办计数（轻量查询，供侧边栏 Badge 轮询） */
const getAdminPendingApprovalCounts = () => {
  const leave = db.prepare(`SELECT COUNT(*) AS c FROM leave_requests WHERE status = 'pending'`).get().c;
  const correction = db.prepare(`SELECT COUNT(*) AS c FROM correction_requests WHERE status = 'pending'`).get().c;
  const appeals = db.prepare(`SELECT COUNT(*) AS c FROM attendance_appeals WHERE status = 'pending'`).get().c;
  const earlyLeave = db.prepare(`SELECT COUNT(*) AS c FROM early_leave_requests WHERE status = 'pending'`).get().c;
  const overtime = db.prepare(`SELECT COUNT(*) AS c FROM overtime_requests WHERE status = 'pending'`).get().c;
  const pendingCount = leave + correction + appeals + earlyLeave + overtime;
  return { leave, correction, appeals, earlyLeave, overtime, pendingCount };
};

/** 管理端：一次性拉取全部待审批（申诉/请假/补卡/早退/加班） */
const fetchAllAdminPendingApprovals = () => {
  const appealRequests = db.prepare(`
    SELECT aa.id, aa.employee_id, 'appeal' AS kind, aa.attendance_id, aa.date, aa.reason,
           aa.original_status, aa.status, aa.created_at,
           e.name AS employee_name, e.department AS employee_department, e.position AS employee_position
    FROM attendance_appeals aa
    JOIN employees e ON e.id = aa.employee_id
    WHERE aa.status = 'pending'
    ORDER BY aa.created_at ASC
  `).all();

  const leaveRequests = db.prepare(`
    SELECT lr.id, lr.employee_id, 'leave' AS kind, lr.type, lr.start_date, lr.end_date, lr.reason, lr.status,
           e.name AS employee_name, e.department AS employee_department, e.position AS employee_position,
           NULL AS correction_date, NULL AS correction_time
    FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    WHERE lr.status = 'pending'
    ORDER BY lr.id DESC
  `).all();

  const correctionRequests = db.prepare(`
    SELECT cr.id, cr.employee_id, 'correction' AS kind, NULL AS type, NULL AS start_date, NULL AS end_date,
           cr.reason, cr.status,
           e.name AS employee_name, e.department AS employee_department, e.position AS employee_position,
           cr.correction_date, cr.correction_time
    FROM correction_requests cr
    JOIN employees e ON e.id = cr.employee_id
    WHERE cr.status = 'pending'
    ORDER BY cr.id DESC
  `).all();

  const earlyLeaveRequests = db.prepare(`
    SELECT el.id, el.employee_id, 'early_leave' AS kind, NULL AS type,
           el.date AS start_date, el.planned_leave_time AS end_date, el.reason, el.status, el.created_at,
           e.name AS employee_name, e.department AS employee_department, e.position AS employee_position,
           el.date AS correction_date, el.planned_leave_time AS correction_time
    FROM early_leave_requests el
    JOIN employees e ON e.id = el.employee_id
    WHERE el.status = 'pending'
    ORDER BY el.id DESC
  `).all();

  const overtimeRequests = db.prepare(`
    SELECT ot.id, ot.employee_id, 'overtime' AS kind, ot.date, ot.duration, ot.type, ot.reason, ot.status,
           ot.created_at,
           e.name AS employee_name, e.department AS employee_department, e.position AS employee_position
    FROM overtime_requests ot
    JOIN employees e ON e.id = ot.employee_id
    WHERE ot.status = 'pending'
    ORDER BY ot.created_at ASC
  `).all().map((row) => ({
    ...row,
    is_holiday_overtime: isHolidayOvertimeDate(row.date),
    holiday_label: isHolidayOvertimeDate(row.date) ? getHolidayDisplayLabel(row.date) : null,
  }));

  const counts = getAdminPendingApprovalCounts();
  return {
    ...counts,
    appealRequests,
    leaveRequests,
    correctionRequests,
    earlyLeaveRequests,
    overtimeRequests,
  };
};

app.get('/api/admin/approvals/pending-count', authenticateToken, requireAdmin, (req, res) => {
  try {
    res.json(getAdminPendingApprovalCounts());
  } catch (error) {
    console.error('Error fetching pending approval count:', error);
    res.status(500).json({ error: '获取待办数量失败' });
  }
});

app.get('/api/admin/approvals/pending', authenticateToken, requireAdmin, (req, res) => {
  try {
    res.json({ success: true, ...fetchAllAdminPendingApprovals() });
  } catch (error) {
    console.error('Error fetching admin pending approvals:', error);
    return sendMpSafeError(res, 500, '获取待审批列表失败');
  }
});

// API 接口：审批中心待处理申请（请假 + 补卡 + 早退，兼容旧前端）
app.get('/api/applications/pending', authenticateToken, requireAdmin, (req, res) => {
  try {
    const payload = fetchAllAdminPendingApprovals();
    res.json({
      leaveRequests: payload.leaveRequests,
      correctionRequests: payload.correctionRequests,
      earlyLeaveRequests: payload.earlyLeaveRequests,
      pendingCount: payload.leave + payload.correction + payload.earlyLeave,
    });
  } catch (error) {
    console.error('Error fetching pending applications:', error);
    return sendMpSafeError(res, 500, '获取审批列表失败');
  }
});

// API 接口：请假申请列表（兼容旧前端）
app.get('/api/leaves', authenticateToken, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT lr.id, lr.employee_id, lr.type, lr.start_date, lr.end_date, lr.reason, lr.status,
             e.name AS employee_name, e.department AS employee_department, e.position AS employee_position
      FROM leave_requests lr
      JOIN employees e ON e.id = lr.employee_id
      WHERE lr.status = 'pending'
      ORDER BY lr.id DESC
    `).all();
    res.json(rows);
  } catch (error) {
    console.error('Error fetching leave requests:', error);
    res.status(500).json({ error: '获取请假列表失败' });
  }
});

// API 接口：员工自助申请休假（答辩演示：提交即批准并联动员工状态）
app.post('/api/leaves/apply', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = Number(req.body.employeeId || authUser?.id);
    const { leaveType, startDate, endDate, reason } = req.body || {};

    if (!employeeId || !leaveType || !startDate || !endDate) {
      return res.status(400).json({ success: false, error: '缺少必要参数：employeeId、leaveType、startDate、endDate' });
    }
    if (String(startDate) > String(endDate)) {
      return res.status(400).json({ success: false, error: '开始日期不能晚于结束日期' });
    }
    if (!isLeaveStartDateValid(startDate)) {
      return res.status(400).json({
        success: false,
        error: `为确保工作交接，休假开始日期须至少在 ${LEAVE_HANDOVER_DAYS} 天之后！`,
        earliestStartDate: getEarliestLeaveStartDate().format('YYYY-MM-DD'),
        handoverDays: LEAVE_HANDOVER_DAYS,
      });
    }
    if (authUser?.role === 'employee' && Number(authUser.id) !== employeeId) {
      return res.status(403).json({ success: false, error: '只能为自己提交休假申请' });
    }

    const employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId);
    if (!employee) {
      return res.status(404).json({ success: false, error: '员工不存在' });
    }

    const dbLeaveType = mapLeaveTypeToDbType(leaveType);
    if (dbLeaveType === '孕假' && normalizeEmployeeGender(employee.gender) !== 'FEMALE') {
      return res.status(400).json({ success: false, error: '孕假/产假仅限女职工申请' });
    }
    const requestedDays = countWeekdaysInRange(startDate, endDate);
    const enriched = enrichEmployeeWithAnnualLeave(employee);

    if (dbLeaveType === '年假') {
      const usedDays = getUsedAnnualLeaveDays(employeeId, dayjs(startDate).year());
      const remaining = Math.max(0, enriched.annualLeaveTotal - usedDays);
      if (requestedDays > remaining) {
        return res.status(400).json({
          success: false,
          error: '您的剩余法定年假不足，请选择其他假别或修改时间！',
          annualLeaveTotal: enriched.annualLeaveTotal,
          annualLeaveUsed: usedDays,
          annualLeaveRemaining: remaining,
          requestedDays,
        });
      }
    }

    const leaveResult = db.prepare(`
      INSERT INTO leave_requests (employee_id, start_date, end_date, type, reason, status)
      VALUES (?, ?, ?, ?, ?, 'approved')
    `).run(employeeId, startDate, endDate, dbLeaveType, reason || null);

    const newStatus = mapLeaveTypeToEmployeeStatus(leaveType);
    db.prepare('UPDATE employees SET status = ? WHERE id = ?').run(newStatus, employeeId);

    const updatedEmployee = enrichEmployeeWithAnnualLeave(
      db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId),
    );
    const statusLabel = getEmployeeStatusLabel(newStatus);

    res.json({
      success: true,
      id: leaveResult.lastInsertRowid,
      message: `休假申请已批准，您的当前状态已变更为【${statusLabel}】！`,
      employeeStatus: newStatus,
      employeeStatusLabel: statusLabel,
      requestedDays,
      employee: updatedEmployee,
    });
  } catch (error) {
    console.error('Error applying leave:', error);
    res.status(500).json({ success: false, error: '提交休假申请失败' });
  }
});

// API 接口：提交请假申请
app.post('/api/leaves', authenticateToken, (req, res) => {
  try {
    const { employee_id, start_date, end_date, type, reason } = req.body;
    if (!employee_id || !start_date || !end_date || !type) {
      return res.status(400).json({ error: '缺少必要参数：employee_id、start_date、end_date、type' });
    }
    if (String(start_date) > String(end_date)) {
      return res.status(400).json({ error: '开始日期不能晚于结束日期' });
    }
    const employee = db.prepare('SELECT id FROM employees WHERE id = ?').get(employee_id);
    if (!employee) {
      return res.status(404).json({ error: '员工不存在' });
    }
    const result = db.prepare(`
      INSERT INTO leave_requests (employee_id, start_date, end_date, type, reason, status)
      VALUES (?, ?, ?, ?, ?, 'pending')
    `).run(employee_id, start_date, end_date, type, reason || null);
    res.json({ success: true, id: result.lastInsertRowid, message: '请假申请已提交' });
  } catch (error) {
    console.error('Error creating leave request:', error);
    res.status(500).json({ error: '提交请假失败' });
  }
});

// API 接口：统一审批（请假/补卡）
const approveApplication = (kind, id, action) => {
  const allowedKinds = ['leave', 'correction'];
  const allowedActions = ['approve', 'reject'];
  if (!allowedKinds.includes(kind) || !allowedActions.includes(action)) {
    const error = new Error('审批路由不存在');
    error.statusCode = 404;
    throw error;
  }

  const table = kind === 'correction' ? 'correction_requests' : 'leave_requests';
  const targetStatus = action === 'approve' ? 'approved' : 'rejected';

  const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  if (!existing) {
    const error = new Error(`${kind === 'correction' ? '补卡' : '请假'}申请不存在`);
    error.statusCode = 404;
    throw error;
  }

  // 幂等控制：仅允许 pending 状态被审批，防止重复操作
  if (existing.status !== 'pending') {
    if (kind === 'leave') {
      return { success: false, message: '该申请已被处理' };
    }
    return { success: false, message: '该补卡申请已被处理' };
  }

  const updateResult = db.prepare(`UPDATE ${table} SET status = ? WHERE id = ? AND status = 'pending'`).run(targetStatus, id);
  if (updateResult.changes === 0) {
    if (kind === 'leave') {
      return { success: false, message: '该申请已被处理' };
    }
    return { success: false, message: '该补卡申请已被处理' };
  }

  if (kind === 'correction' && targetStatus === 'approved') {
    const attendanceRow = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?').get(existing.employee_id, existing.correction_date);
    const newClock = existing.correction_time || null;
    if (attendanceRow) {
      db.prepare('UPDATE attendance SET status = ?, status_in = COALESCE(status_in, ?), status_out = COALESCE(status_out, ?) WHERE employee_id = ? AND date = ?')
        .run('正常', '正常', '正常', existing.employee_id, existing.correction_date);
    } else if (newClock) {
      db.prepare('INSERT INTO attendance (employee_id, date, clock_in, status_in, status) VALUES (?, ?, ?, ?, ?)')
        .run(existing.employee_id, existing.correction_date, newClock, '正常', '正常');
    }
  }

  return {
    success: true,
    message: `${kind === 'correction' ? '补卡' : '请假'}已${targetStatus === 'approved' ? '通过' : '拒绝'}`,
  };
};

const formatNoticeDateLabel = (dateStr) => {
  if (!dateStr) return '';
  const parsed = dayjs(dateStr);
  return parsed.isValid() ? parsed.format('M月D日') : String(dateStr);
};

const insertEmployeeNotification = (employeeId, title, content, type = 'system') => {
  const result = db.prepare(`
    INSERT INTO employee_messages (employee_id, title, content, type, is_read)
    VALUES (?, ?, ?, ?, 0)
  `).run(employeeId, title, content, type);
  return result.lastInsertRowid;
};

const notifyLeaveApplicationResult = (existing, targetStatus) => {
  const typeLabel = existing.type || '请假';
  const dateRange = `${existing.start_date || ''}${existing.end_date ? ` ~ ${existing.end_date}` : ''}`.trim();
  const approved = targetStatus === 'approved';
  const title = approved ? `【审批结果】${typeLabel}申请已通过` : `【审批结果】${typeLabel}申请已拒绝`;
  const content = approved
    ? `您的${typeLabel}申请${dateRange ? `（${dateRange}）` : ''}已被管理员批准。`
    : `您的${typeLabel}申请${dateRange ? `（${dateRange}）` : ''}已被管理员拒绝，如有疑问请联系人事。`;
  insertEmployeeNotification(existing.employee_id, title, content, 'approval');
};

const notifyCorrectionApplicationResult = (existing, targetStatus) => {
  const dateLabel = formatNoticeDateLabel(existing.correction_date);
  const timePart = existing.correction_time ? ` ${existing.correction_time}` : '';
  const approved = targetStatus === 'approved';
  const title = approved ? '【审批结果】补卡申请已通过' : '【审批结果】补卡申请已拒绝';
  const content = approved
    ? `您的${dateLabel}补卡申请${timePart}已被管理员批准，考勤已更新。`
    : `您的${dateLabel}补卡申请已被管理员拒绝，如有疑问请联系人事。`;
  insertEmployeeNotification(existing.employee_id, title, content, 'approval');
};

const approveApplicationWithNotify = (kind, id, action) => {
  const result = approveApplication(kind, id, action);
  if (!result?.success) return result;

  const table = kind === 'correction' ? 'correction_requests' : 'leave_requests';
  const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  if (!existing) return result;

  const targetStatus = action === 'approve' ? 'approved' : 'rejected';
  if (kind === 'correction') {
    notifyCorrectionApplicationResult(existing, targetStatus);
  } else {
    notifyLeaveApplicationResult(existing, targetStatus);
  }
  return result;
};

app.put('/api/applications/:kind/:id/:action', authenticateToken, requireAdmin, (req, res, next) => {
  const tx = db.transaction((kind, id, action) => approveApplicationWithNotify(kind, id, action));

  try {
    const kind = String(req.params.kind || '').trim();
    const id = Number(req.params.id);
    const action =
      normalizeApplicationPathAction(req.params.action)
      || normalizeApplicationPathAction(req.body?.action)
      || normalizeApplicationPathAction(req.query?.action);

    if (!kind || !id || !action) {
      return sendMpSafeError(res, 400, '缺少必要参数：kind、id、action（approve/reject）');
    }

    const result = tx(kind, id, action);
    return res.json(result);
  } catch (error) {
    next(error);
  }
});

// 小程序兼容：POST + JSON Body 审批请假/补卡（与 PUT 路径参数版等价）
app.post('/api/applications/:kind/:id/handle', authenticateToken, requireAdmin, (req, res, next) => {
  const tx = db.transaction((kind, id, action) => approveApplicationWithNotify(kind, id, action));

  try {
    const kind = String(req.params.kind || req.body?.kind || '').trim();
    const id = Number(req.params.id || req.body?.id);
    const action =
      normalizeApplicationPathAction(req.body?.action)
      || normalizeApplicationPathAction(req.query?.action);

    if (!kind || !id || !action) {
      return sendMpSafeError(res, 400, '缺少必要参数：kind、id、action（approve/reject）');
    }

    const result = tx(kind, id, action);
    return res.json(result);
  } catch (error) {
    next(error);
  }
});

// API 接口：请假审批（兼容旧前端）
app.post('/api/leaves/approve', authenticateToken, requireAdmin, (req, res, next) => {
  const tx = db.transaction((id, status) => {
    const action = status === 'approved' ? 'approve' : status === 'rejected' ? 'reject' : null;
    if (!action) {
      const error = new Error('无效的审批状态');
      error.statusCode = 400;
      throw error;
    }
    return approveApplicationWithNotify('leave', id, action);
  });

  try {
    const { id, status } = req.body;
    if (!id || !status) {
      return res.status(400).json({ error: '缺少必要参数：id、status' });
    }
    const result = tx(id, status);
    res.json(result);
  } catch (error) {
    next(error);
  }
});



// API 接口：获取考勤规则设置
app.get('/api/settings/attendance', authenticateToken, (req, res) => {
  try {
    const rules = getAttendanceRules();
    res.json({
      success: true,
      work_start_time: rules.workStartTime,
      work_end_time: rules.workEndTime
    });
  } catch (error) {
    console.error('Error fetching attendance settings:', error);
    res.status(500).json({ error: '获取考勤规则失败' });
  }
});

// API 接口：更新考勤规则设置
app.put('/api/settings/attendance', authenticateToken, (req, res) => {
  try {
    const { work_start_time, work_end_time } = req.body;
    if (!work_start_time || !work_end_time) {
      return res.status(400).json({ error: '缺少上下班时间参数' });
    }

    const timePattern = /^\d{2}:\d{2}:\d{2}$/;
    if (!timePattern.test(work_start_time) || !timePattern.test(work_end_time)) {
      return res.status(400).json({ error: '时间格式必须为 HH:mm:ss' });
    }

    const upsert = db.prepare(`
      INSERT INTO system_settings (key, value, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `);
    upsert.run('work_start_time', work_start_time);
    upsert.run('work_end_time', work_end_time);

    res.json({ success: true, message: '考勤规则保存成功' });
  } catch (error) {
    console.error('Error updating attendance settings:', error);
    res.status(500).json({ error: '保存考勤规则失败' });
  }
});

// API 接口：获取员工详情（含实时画像：状态、年假、预计收入）
app.get('/api/employees/:id', (req, res) => {
  const { id } = req.params;
  const getEmployee = db.prepare('SELECT * FROM employees WHERE id = ?');
  const employee = getEmployee.get(id);

  if (!employee) {
    return res.status(404).json({ error: '员工不存在' });
  }

  const enriched = enrichEmployeeWithAnnualLeave(employee);
  const month = dayjs().format('YYYY-MM');
  let insights = null;
  try {
    insights = buildEmployeeDashboardInsights(Number(id), month);
  } catch (error) {
    console.warn('[employees/:id] insights unavailable:', error.message);
  }

  res.json({
    ...enriched,
    gender: normalizeEmployeeGender(enriched.gender),
    annualLeaveUsed: insights?.annualLeaveUsed ?? 0,
    annualLeaveRemaining: insights?.annualLeaveRemaining ?? enriched.annualLeaveTotal ?? 0,
    estimatedIncome: insights?.salaryEstimate?.estimatedIncome ?? enriched.base_salary ?? 8000,
    activeLeave: insights?.activeLeave ?? null,
  });
});

// API 接口：添加新员工
app.post('/api/employees', (req, res) => {
  const { name, position, department, hire_date, prior_work_years = 0, status = EMPLOYEE_STATUS.NORMAL } = req.body;
  
  if (!name || !position || !department || !hire_date) {
    return res.status(400).json({ error: '缺少必要参数' });
  }
  
  const normalizedStatus = Object.values(EMPLOYEE_STATUS).includes(status) ? status : EMPLOYEE_STATUS.NORMAL;
  const insertEmployee = db.prepare('INSERT INTO employees (name, position, department, hire_date, prior_work_years, status) VALUES (?, ?, ?, ?, ?, ?)');
  const result = insertEmployee.run(name, position, department, hire_date, Number(prior_work_years) || 0, normalizedStatus);
  
  res.json(enrichEmployeeWithAnnualLeave({
    success: true,
    id: result.lastInsertRowid,
    name,
    position,
    department,
    hire_date,
    prior_work_years: Number(prior_work_years) || 0,
    status: normalizedStatus,
  }));
});

// API 接口：更新员工信息
app.put('/api/employees/:id', (req, res) => {
  const { id } = req.params;
  const { name, position, department, hire_date, prior_work_years = 0, status = EMPLOYEE_STATUS.NORMAL } = req.body;

  const target = getEmployeeIdentity(id);
  if (!target) {
    return res.status(404).json({ success: false, error: '员工不存在' });
  }
  if (isProtectedSystemAdmin(target) || isProtectedSystemAdmin(name)) {
    return rejectProtectedAdminOp(res);
  }
  
  if (!name || !position || !department || !hire_date) {
    return res.status(400).json({ error: '缺少必要参数' });
  }
  
  const normalizedStatus = Object.values(EMPLOYEE_STATUS).includes(status) ? status : EMPLOYEE_STATUS.NORMAL;
  const updateEmployee = db.prepare('UPDATE employees SET name = ?, position = ?, department = ?, hire_date = ?, prior_work_years = ?, status = ? WHERE id = ?');
  const result = updateEmployee.run(name, position, department, hire_date, Number(prior_work_years) || 0, normalizedStatus, id);
  
  if (result.changes === 0) {
    return res.status(404).json({ error: '员工不存在' });
  }
  
  res.json(enrichEmployeeWithAnnualLeave({
    success: true,
    id: parseInt(id, 10),
    name,
    position,
    department,
    hire_date,
    prior_work_years: Number(prior_work_years) || 0,
    status: normalizedStatus,
  }));
});

// API 接口：删除员工
app.delete('/api/employees/:id', (req, res) => {
  const { id } = req.params;

  const target = getEmployeeIdentity(id);
  if (!target) {
    return res.status(404).json({ success: false, error: '员工不存在' });
  }
  if (isProtectedSystemAdmin(target)) {
    return rejectProtectedAdminOp(res);
  }

  const deleteEmployee = db.prepare('DELETE FROM employees WHERE id = ?');
  const result = deleteEmployee.run(id);
  
  if (result.changes === 0) {
    return res.status(404).json({ error: '员工不存在' });
  }
  
  res.json({ success: true, message: '员工删除成功' });
});

// API 接口：上传员工头像
app.post('/api/employees/:id/avatar', upload.single('avatar'), (req, res) => {
  const { id } = req.params;

  const target = getEmployeeIdentity(id);
  if (target && isProtectedSystemAdmin(target)) {
    return rejectProtectedAdminOp(res);
  }

  const avatarPath = req.file ? `/uploads/avatars/${req.file.filename}` : null;
  
  if (!avatarPath) {
    return res.status(400).json({ error: '请选择要上传的文件' });
  }
  
  const updateAvatar = db.prepare('UPDATE employees SET avatar_path = ? WHERE id = ?');
  const result = updateAvatar.run(avatarPath, id);
  
  if (result.changes === 0) {
    return res.status(404).json({ error: '员工不存在' });
  }
  
  res.json({ success: true, message: '头像上传成功', avatar_path: avatarPath });
});

// API 接口：获取一般统计数据
app.get('/api/statistics', (req, res) => {
  const getTotalEmployees = db.prepare(`SELECT COUNT(*) as total FROM employees WHERE ${EMPLOYEE_ONLY_WHERE}`);
  const totalEmployees = getTotalEmployees.get();
  
  const getDepartmentDistribution = db.prepare(`
    SELECT department, COUNT(*) as count
    FROM employees
    WHERE ${EMPLOYEE_ONLY_WHERE}
    GROUP BY department
  `);
  const departmentDistribution = getDepartmentDistribution.all();
  
  res.json({
    totalEmployees: totalEmployees.total,
    departmentDistribution
  });
});

// API 接口：获取详细统计数据
app.get('/api/stats', (req, res) => {
  try {
    const getTotalEmployees = db.prepare(`SELECT COUNT(*) as total FROM employees WHERE ${EMPLOYEE_ONLY_WHERE}`);
    const totalEmployees = getTotalEmployees.get();
    
    const getDepartmentStats = db.prepare(`
      SELECT department, COUNT(*) as count
      FROM employees
      WHERE ${EMPLOYEE_ONLY_WHERE}
      GROUP BY department
    `);
    const departmentStats = getDepartmentStats.all();
    
    // 转换 departmentStats 为前端需要的格式
    const departmentDistribution = departmentStats.map(item => ({
      name: item.department,
      value: item.count
    }));
    
    // 找出人数最多的部门
    const topDeptRow = departmentStats.reduce(
      (max, current) => (current.count > (max.count || 0) ? current : max),
      { department: '核心部门', count: 0 }
    );
    const topDept = {
      name: topDeptRow.department || '核心部门',
      count: topDeptRow.count || 0
    };
    
    res.json({
      total: totalEmployees.total,
      departmentDistribution,
      topDept
    });
  } catch (error) {
    console.error('Error getting stats:', error);
    // 防止前端崩溃，返回默认值
    res.json({
      total: 0,
      departmentDistribution: [],
      topDept: { name: '核心部门', count: 0 }
    });
  }
});

// API 接口：导出员工数据到 Excel
app.get('/api/export', (req, res) => {
  const getEmployees = db.prepare('SELECT * FROM employees');
  const employees = getEmployees.all();
  
  const worksheet = XLSX.utils.json_to_sheet(employees);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '员工数据');
  
  const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
  
  res.setHeader('Content-Disposition', 'attachment; filename=employees.xlsx');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(excelBuffer);
});

// API 接口：员工打卡（兼容旧/新前端）
app.post('/api/attendance/clock', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) {
      return res.status(401).json({ error: '未授权' });
    }

    const employeeId = authUser.role === 'employee' ? authUser.id : req.body.employee_id;
    const punchType = req.body.type || req.body.clock_type || req.body.punchType || 'in';
    if (!employeeId) {
      return res.status(400).json({ error: '缺少员工ID' });
    }

    const punchTarget = db.prepare('SELECT id, name, role FROM employees WHERE id = ?').get(employeeId);
    if (!isAttendanceEligibleEmployee(punchTarget)) {
      return res.status(400).json({ success: false, message: '系统管理员不参与考勤打卡' });
    }

    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const currentTime = now.toTimeString().substring(0, 8);
    const existingRecord = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?').get(employeeId, today);

    if (isHolidayDate(today)) {
      return res.json({ success: true, message: '节假日无需打卡', record: null });
    }

    const shift = getEmployeeShift(employeeId);
    const startTime = shift?.start_time || '09:00:00';
    const endTime = shift?.end_time || '18:00:00';
    const grace = Number(shift?.grace_period_minutes || 0);

    let record;
    if (punchType === 'out') {
      const { statusOut, status } = applyClockOutStatus(
        employeeId,
        today,
        currentTime,
        endTime,
        existingRecord?.status_in,
      );
      if (existingRecord) {
        db.prepare('UPDATE attendance SET clock_out = ?, status_out = ?, status = ? WHERE id = ?').run(
          currentTime,
          statusOut,
          status,
          existingRecord.id,
        );
        record = { ...existingRecord, clock_out: currentTime, status_out: statusOut, status };
      } else {
        const result = db
          .prepare(
            'INSERT INTO attendance (employee_id, date, clock_out, status_out, status) VALUES (?, ?, ?, ?, ?)',
          )
          .run(employeeId, today, currentTime, statusOut, status);
        record = {
          id: result.lastInsertRowid,
          employee_id: employeeId,
          date: today,
          clock_in: null,
          clock_out: currentTime,
          status_out: statusOut,
          status,
          status_in: null,
        };
      }
      return res.json({ success: true, message: '下班打卡成功', record });
    }

    const threshold = dayjs(startTime, 'HH:mm:ss').add(grace, 'minute');
    const statusIn = dayjs(currentTime, 'HH:mm:ss').isAfter(threshold) ? '迟到' : '正常';
    if (existingRecord) {
      db.prepare('UPDATE attendance SET clock_in = ?, status_in = ?, status = ? WHERE id = ?').run(currentTime, statusIn, statusIn, existingRecord.id);
      record = { ...existingRecord, clock_in: currentTime, status_in: statusIn, status: statusIn };
    } else {
      const result = db.prepare('INSERT INTO attendance (employee_id, date, clock_in, status_in, status) VALUES (?, ?, ?, ?, ?)').run(employeeId, today, currentTime, statusIn, statusIn);
      record = { id: result.lastInsertRowid, employee_id: employeeId, date: today, clock_in: currentTime, clock_out: null, status_in: statusIn, status: statusIn, status_out: null };
    }

    res.json({
      success: true,
      message: '上班打卡成功',
      record
    });
  } catch (error) {
    console.error('Error clocking in:', error);
    res.status(500).json({ error: '打卡失败' });
  }
});

// API 接口：员工下班打卡（后端强制使用服务器时间）
app.post('/api/attendance/clock-out', authenticateToken, (req, res) => {
  try {
    const authUser = resolveAuthUser(req);
    if (!authUser) {
      return res.status(401).json({ error: '未授权' });
    }

    const employeeId = authUser.role === 'employee' ? authUser.id : req.body.employee_id;
    if (!employeeId) {
      return res.status(400).json({ error: '缺少员工ID' });
    }

    const punchTarget = db.prepare('SELECT id, name, role FROM employees WHERE id = ?').get(employeeId);
    if (!isAttendanceEligibleEmployee(punchTarget)) {
      return res.status(400).json({ success: false, message: '系统管理员不参与考勤打卡' });
    }

    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const currentTime = now.toTimeString().substring(0, 8);
    const rules = getAttendanceRules();

    const existingRecord = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?').get(employeeId, today);
    if (!existingRecord) {
      return res.status(404).json({ error: '今日暂无上班打卡记录' });
    }
    if (existingRecord.clock_out) {
      return res.status(400).json({ error: '今日已完成下班打卡' });
    }

    const { statusOut, status } = applyClockOutStatus(
      employeeId,
      today,
      currentTime,
      rules.workEndTime,
      existingRecord.status_in,
    );
    db.prepare('UPDATE attendance SET clock_out = ?, status_out = ?, status = ? WHERE id = ?').run(
      currentTime,
      statusOut,
      status,
      existingRecord.id,
    );

    res.json({
      success: true,
      message: '下班打卡成功',
      record: {
        ...existingRecord,
        clock_out: currentTime,
        status_out: statusOut,
        status,
      },
    });
  } catch (error) {
    console.error('Error clocking out:', error);
    res.status(500).json({ error: '打卡失败' });
  }
});

// API 接口：获取今日打卡记录
app.get('/api/attendance/today', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employee_id = authUser?.role === 'employee' ? authUser.id : req.query.employee_id;
    const today = new Date().toISOString().split('T')[0];
    
    if (!employee_id) {
      return res.status(400).json({ error: '缺少员工ID' });
    }
    
    const getAttendance = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?');
    const record = getAttendance.get(employee_id, today);

    const isWorkDay = checkIsWorkDay(today);
    const employeeStatus = getEmployeeStatusById(Number(employee_id));
    const attendanceExempt = isEmployeeAttendanceExempt(employeeStatus);
    const resolvedStatus = resolveAttendanceDisplayStatus(today, Number(employee_id), record);

    if (record) {
      return res.json({
        success: true,
        isWorkDay,
        employeeStatus,
        attendanceExempt,
        record: { ...record, status: resolvedStatus },
      });
    }

    if (resolvedStatus !== '未打卡') {
      return res.json({
        success: true,
        isWorkDay,
        employeeStatus,
        attendanceExempt,
        record: {
          employee_id: Number(employee_id),
          date: today,
          clock_in: null,
          clock_out: null,
          status: resolvedStatus,
          status_in: null,
          status_out: null,
        },
      });
    }

    if (!isWorkDay) {
      return res.json({
        success: true,
        isWorkDay: false,
        employeeStatus,
        attendanceExempt,
        record: {
          employee_id: Number(employee_id),
          date: today,
          clock_in: null,
          clock_out: null,
          status: '放假',
          status_in: null,
          status_out: null,
        },
      });
    }

    return res.json({
      success: true,
      isWorkDay: true,
      employeeStatus,
      attendanceExempt,
      record: null,
    });
  } catch (error) {
    console.error('Error getting today\'s attendance:', error);
    res.status(500).json({ error: '获取打卡记录失败' });
  }
});

// API 接口：获取考勤列表
const queryAttendanceRecords = (queryDate, deptFilter, authUser) => {
  const isWorkDay = checkIsWorkDay(queryDate);

  let sql = `
    SELECT e.id as employee_id,
           e.name,
           e.department as employee_department,
           e.position,
           a.id,
           COALESCE(a.date, ?) AS date,
           a.clock_in,
           a.clock_out,
           a.status AS raw_status,
           a.status_in,
           a.status_out
    FROM employees e
    LEFT JOIN attendance a ON e.id = a.employee_id AND DATE(a.date) = DATE(?)
    WHERE (? = '' OR e.department = ?)
      AND ${EMPLOYEE_ONLY_WHERE_E}
  `;
  const params = [queryDate, queryDate, deptFilter, deptFilter];

  if (authUser?.role === 'employee') {
    sql += ' AND e.id = ?';
    params.push(authUser.id);
  }

  const rawData = db.prepare(sql).all(...params);

  const records = rawData.map((item) => {
    const attendanceRow = item.id
      ? { id: item.id, status: item.raw_status, clock_in: item.clock_in, clock_out: item.clock_out }
      : null;
    const status = resolveAttendanceDisplayStatus(queryDate, item.employee_id, attendanceRow);
    return {
      id: item.id,
      employee_id: item.employee_id,
      date: item.date,
      clock_in: item.clock_in,
      clock_out: item.clock_out,
      status,
      status_in: item.status_in,
      status_out: item.status_out,
      name: item.name,
      employee_department: item.employee_department,
      position: item.position,
      is_work_day: isWorkDay,
    };
  });

  const expectedAttendance = isWorkDay ? records.length : 0;
  const abnormalEmployees = isWorkDay
    ? records.filter((item) => item.status === '未打卡' || item.status === '迟到')
    : [];

  return {
    records,
    meta: {
      date: queryDate,
      isWorkDay,
      expectedAttendance,
      holidayLabel: isWorkDay ? null : getHolidayDisplayLabel(queryDate),
      abnormalCount: abnormalEmployees.length,
    },
  };
};

/** 大屏看板：按部门统计当日正常到岗率 */
const NORMAL_ON_DUTY_STATUSES = ['正常', '已审批早退'];

const buildDepartmentAttendanceRates = (records) => {
  const buckets = new Map();
  (records || []).forEach((row) => {
    const department = String(row.employee_department || row.department || '未分配').trim() || '未分配';
    if (!buckets.has(department)) {
      buckets.set(department, { department, total: 0, normal: 0 });
    }
    const bucket = buckets.get(department);
    bucket.total += 1;
    const status = row.status || '未打卡';
    if (NORMAL_ON_DUTY_STATUSES.includes(status)) {
      bucket.normal += 1;
    }
  });

  return Array.from(buckets.values())
    .map(({ department, total, normal }) => ({
      department,
      total,
      normal,
      attendanceRate: total > 0 ? Math.round((normal / total) * 100) : 0,
    }))
    .sort((a, b) => b.attendanceRate - a.attendanceRate || a.department.localeCompare(b.department, 'zh-CN'));
};

const buildTodayAttendanceSummary = (records, queryDate, isWorkDay) => {
  let checkedIn = 0;
  let abnormal = 0;
  let onLeave = 0;
  records.forEach((row) => {
    const s = row.status || '未打卡';
    if (s === '正常' || s === '已审批早退') checkedIn += 1;
    else if (s === '请假' || s === '已准假' || s === '放假') onLeave += 1;
    else if (s === '未打卡' || s === '迟到' || s === '早退' || s === '异常早退') abnormal += 1;
  });
  const total = records.length;
  return {
    date: queryDate,
    isWorkDay,
    summary: {
      checkedIn,
      abnormal,
      onLeave,
      total,
      rate: total ? Math.round((checkedIn / total) * 100) : 0,
    },
    employees: records.map((row) => ({
      employeeId: row.employee_id,
      employee_id: row.employee_id,
      name: row.name,
      department: row.employee_department,
      employee_department: row.employee_department,
      position: row.position,
      status: row.status,
      clockIn: row.clock_in,
      clockOut: row.clock_out,
      clock_in: row.clock_in,
      clock_out: row.clock_out,
    })),
  };
};

app.get('/api/dashboard/department-attendance', authenticateToken, requireAdmin, (req, res) => {
  try {
    const queryDate = dayjs(req.query.date || dayjs().format('YYYY-MM-DD')).format('YYYY-MM-DD');
    if (!dayjs(queryDate).isValid()) {
      return res.status(400).json({ success: false, error: 'date 格式无效，应为 YYYY-MM-DD' });
    }
    const authUser = req.user || resolveAuthUser(req);
    const { records, meta } = queryAttendanceRecords(queryDate, '', authUser);
    if (!meta.isWorkDay) {
      return res.json([]);
    }
    res.json(buildDepartmentAttendanceRates(records));
  } catch (error) {
    console.error('Error fetching department attendance dashboard:', error);
    res.status(500).json({ success: false, error: '获取部门出勤率失败' });
  }
});

app.get('/api/attendance/today-summary', authenticateToken, requireAdmin, (req, res) => {
  try {
    const queryDate = dayjs(req.query.date || dayjs().format('YYYY-MM-DD')).format('YYYY-MM-DD');
    const authUser = req.user || resolveAuthUser(req);
    const { records, meta } = queryAttendanceRecords(queryDate, '', authUser);
    const payload = buildTodayAttendanceSummary(records, queryDate, meta.isWorkDay);
    res.json({
      success: true,
      code: 200,
      msg: 'ok',
      data: payload,
      ...payload,
    });
  } catch (error) {
    console.error('Error fetching today attendance summary:', error);
    res.status(500).json({ success: false, error: '获取今日考勤简报失败' });
  }
});

app.get('/api/attendance', authenticateToken, (req, res) => {
  try {
    const { date, department } = req.query;
    const today = new Date().toISOString().split('T')[0];
    const queryDate = date || today;
    const deptFilter = department || '';
    const authUser = req.user || resolveAuthUser(req);

    console.log('[attendance] 查询日期:', queryDate, '是否工作日:', checkIsWorkDay(queryDate));

    const { records, meta } = queryAttendanceRecords(queryDate, deptFilter, authUser);

    res.json({
      records,
      meta,
    });
  } catch (error) {
    console.error('Error getting attendance list:', error);
    res.json({
      records: [],
      meta: { date: dayjs().format('YYYY-MM-DD'), isWorkDay: true, expectedAttendance: 0, holidayLabel: null },
    });
  }
});

app.get('/api/calendar/workday-map', authenticateToken, async (req, res) => {
  try {
    const from = String(req.query.from || dayjs().format('YYYY-MM-DD'));
    const to = String(req.query.to || from);
    const years = new Set([dayjs(from).year(), dayjs(to).year()]);
    for (const year of years) {
      await ensureHolidayYearSynced(db, year);
    }
    res.json(buildWorkdayMap(from, to));
  } catch (error) {
    console.error('Error building workday map:', error);
    res.status(500).json({ error: '获取历法信息失败' });
  }
});

/** 按年获取完整历法字典（节日/假期/补班） */
app.get('/api/calendar/rules', authenticateToken, async (req, res) => {
  try {
    const year = Number(req.query.year || dayjs().year());
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: '无效年份' });
    }
    const syncResult = await ensureHolidayYearSynced(db, year);
    const rules = buildYearRulesMap(db, year);
    res.json({
      year,
      rules,
      count: Object.keys(rules).length,
      synced: syncResult.synced,
      source: syncResult.source || null,
      fallback: syncResult.fallback || null,
    });
  } catch (error) {
    console.error('Error fetching calendar rules:', error);
    res.status(500).json({ error: error.message || '获取历法规则失败' });
  }
});

/** 管理员：强制同步指定年份历法（timor API → 本地 archive 兜底） */
app.post('/api/calendar/sync', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const year = Number(req.body?.year || req.query?.year);
    const source = String(req.body?.source || 'auto');
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: '无效年份' });
    }
    const result = await forceSyncHolidayYear(db, year, source);
    const rules = buildYearRulesMap(db, year);
    res.json({
      success: true,
      year,
      count: result.count,
      source: result.source,
      rulesCount: Object.keys(rules).length,
      message: `${year} 年历法已同步（来源：${result.source}，共 ${result.count} 条）`,
    });
  } catch (error) {
    console.error('Error syncing calendar:', error);
    res.status(500).json({ error: error.message || '同步历法失败' });
  }
});

app.get('/api/attendance/calendar', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = authUser?.role === 'employee' ? authUser.id : req.query.employee_id;
    const month = String(req.query.month || dayjs().format('YYYY-MM'));
    if (!employeeId) return res.status(400).json({ error: '缺少员工ID' });

    const start = `${month}-01`;
    const end = dayjs(start).endOf('month').format('YYYY-MM-DD');
    const rows = db.prepare(`
      SELECT a.id, a.date, a.clock_in, a.clock_out, a.status, a.status_in, a.status_out
      FROM attendance a
      WHERE a.employee_id = ? AND DATE(a.date) BETWEEN DATE(?) AND DATE(?)
      ORDER BY a.date ASC
    `).all(employeeId, start, end);

    const recordByDate = new Map();
    rows.forEach((row) => {
      const dateKey = dayjs(row.date).format('YYYY-MM-DD');
      recordByDate.set(dateKey, row);
    });

    const enriched = [];
    let cursor = dayjs(start).startOf('day');
    const monthEnd = dayjs(end).startOf('day');
    while (cursor.isBefore(monthEnd) || cursor.isSame(monthEnd, 'day')) {
      const dateKey = cursor.format('YYYY-MM-DD');
      const row = recordByDate.get(dateKey) || null;
      const status = resolveAttendanceDisplayStatus(dateKey, employeeId, row);
      const inLeaveRange = hasApprovedLeaveOnDate(employeeId, dateKey);
      if (row || inLeaveRange || status !== '未打卡') {
        enriched.push({
          ...(row || {
            date: dateKey,
            clock_in: null,
            clock_out: null,
            status_in: null,
            status_out: null,
          }),
          date: dateKey,
          status,
          is_work_day: checkIsWorkDay(dateKey),
        });
      }
      cursor = cursor.add(1, 'day');
    }

    res.json(enriched);
  } catch (error) {
    console.error('Error fetching attendance calendar:', error);
    res.status(500).json({ error: '获取月历失败' });
  }
});

app.get('/api/attendance/detail', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = authUser?.role === 'employee' ? authUser.id : req.query.employee_id;
    const date = String(req.query.date || '');
    if (!employeeId || !date) return res.status(400).json({ error: '缺少参数' });
    const record = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?').get(employeeId, date);
    res.json({ success: true, record: record || null });
  } catch (error) {
    console.error('Error fetching attendance detail:', error);
    res.status(500).json({ error: '获取详情失败' });
  }
});

app.get('/api/requests/employee', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });
    const leaveRequests = db.prepare('SELECT * FROM leave_requests WHERE employee_id = ? ORDER BY id DESC').all(authUser.id);
    const correctionRequests = db.prepare('SELECT * FROM correction_requests WHERE employee_id = ? ORDER BY id DESC').all(authUser.id);
    const overtimeRequests = db.prepare(`
      SELECT id, date, duration, type, reason, status, created_at
      FROM overtime_requests WHERE employee_id = ? ORDER BY id DESC LIMIT 30
    `).all(authUser.id);
    const earlyLeaveRequests = db.prepare(`
      SELECT id, date, planned_leave_time, reason, status, created_at
      FROM early_leave_requests WHERE employee_id = ? ORDER BY id DESC LIMIT 30
    `).all(authUser.id);
    res.json({ leaveRequests, correctionRequests, overtimeRequests, earlyLeaveRequests });
  } catch (error) {
    console.error('Error fetching employee requests:', error);
    res.status(500).json({ error: '获取申请中心数据失败' });
  }
});

// API 接口：员工个人中心洞察（薪资预估 / 弹性豁免 / 纪念日）
app.get('/api/employee/dashboard-insights', authenticateToken, (req, res, next) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });

    const employeeId = authUser.role === 'employee' ? authUser.id : Number(req.query.employee_id);
    if (!employeeId) return res.status(400).json({ error: '缺少员工ID' });

    const month = String(req.query.month || dayjs().format('YYYY-MM'));
    const insights = buildEmployeeDashboardInsights(employeeId, month);
    res.json({ success: true, ...insights });
  } catch (error) {
    next(error);
  }
});

// API 接口：历史月份薪资查询（SQLite 快照，无记录则自动生成）
app.get('/api/payroll', authenticateToken, (req, res, next) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ success: false, error: '未授权' });

    const employeeId = Number(req.query.employeeId || req.query.employee_id);
    const month = String(req.query.month || dayjs().format('YYYY-MM'));
    if (!employeeId) {
      return res.status(400).json({ success: false, error: '缺少 employeeId 参数' });
    }
    if (authUser.role === 'employee' && Number(authUser.id) !== employeeId) {
      return res.status(403).json({ success: false, error: '无权查看他人薪资' });
    }

    const snapshot = getOrCreatePayrollSnapshot(employeeId, month);
    res.json({
      success: true,
      code: 200,
      msg: 'ok',
      data: snapshot,
    });
  } catch (error) {
    next(error);
  }
});

// API 接口：小程序请假申请
app.post('/api/applications/leave', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = Number(req.body.employeeId || authUser?.id);
    const { leaveType, startTime, endTime, reason } = req.body || {};
    const startDate = dayjs(startTime).isValid() ? dayjs(startTime).format('YYYY-MM-DD') : String(startTime || '').trim();
    const endDate = dayjs(endTime).isValid() ? dayjs(endTime).format('YYYY-MM-DD') : String(endTime || '').trim();

    if (!employeeId || !leaveType || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        error: '缺少必要参数：employeeId、leaveType、startTime、endTime',
      });
    }
    if (startDate > endDate) {
      return res.status(400).json({ success: false, error: '开始日期不能晚于结束日期' });
    }
    if (authUser?.role === 'employee' && Number(authUser.id) !== employeeId) {
      return res.status(403).json({ success: false, error: '只能为自己提交请假申请' });
    }

    const employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId);
    if (!employee) {
      return res.status(404).json({ success: false, error: '员工不存在' });
    }

    const dbLeaveType = mapLeaveTypeToDbType(leaveType);
    const requestedDays = countWeekdaysInRange(startDate, endDate);
    const enriched = enrichEmployeeWithAnnualLeave(employee);

    if (dbLeaveType === '年假') {
      const usedDays = getUsedAnnualLeaveDays(employeeId, dayjs(startDate).year());
      const remaining = Math.max(0, enriched.annualLeaveTotal - usedDays);
      if (requestedDays > remaining) {
        return res.status(400).json({
          success: false,
          error: '剩余法定年假不足，请修改时间或选择其他假别',
          annualLeaveRemaining: remaining,
          requestedDays,
        });
      }
    }

    const result = db.prepare(`
      INSERT INTO leave_requests (employee_id, start_date, end_date, type, reason, status)
      VALUES (?, ?, ?, ?, ?, 'pending')
    `).run(employeeId, startDate, endDate, dbLeaveType, reason || null);

    res.json({
      success: true,
      code: 200,
      msg: '请假申请已提交，等待审批',
      data: {
        id: result.lastInsertRowid,
        employeeId,
        leaveType: dbLeaveType,
        startTime: startDate,
        endTime: endDate,
        requestedDays,
        status: 'pending',
      },
    });
  } catch (error) {
    console.error('Error submitting leave application:', error);
    res.status(500).json({ success: false, error: '提交请假申请失败' });
  }
});

// API 接口：员工假期余额看板
app.get('/api/vacation/balance', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = Number(req.query.employeeId || req.query.employee_id || authUser?.id);
    if (!employeeId) {
      return res.status(400).json({ success: false, error: '缺少 employeeId 参数' });
    }
    if (authUser?.role === 'employee' && Number(authUser.id) !== employeeId) {
      return res.status(403).json({ success: false, error: '无权查看他人假期余额' });
    }

    const employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId);
    if (!employee) {
      return res.status(404).json({ success: false, error: '员工不存在' });
    }

    const year = parseInt(String(req.query.year || dayjs().year()), 10) || dayjs().year();
    const enriched = enrichEmployeeWithAnnualLeave(employee);
    const annualLeaveUsed = getUsedAnnualLeaveDays(employeeId, year);
    const annualLeaveRemaining = Math.max(0, enriched.annualLeaveTotal - annualLeaveUsed);
    const flexBalance = getFlexLeaveBalanceHours(employeeId, year);
    const usedLeaveDays = getTotalUsedLeaveDays(employeeId, year);

    res.json({
      success: true,
      code: 200,
      msg: 'ok',
      data: {
        employeeId,
        year,
        annualLeaveTotal: enriched.annualLeaveTotal,
        annualLeaveRemaining,
        flexLeaveHoursRemaining: flexBalance.remaining,
        usedLeaveDays,
      },
    });
  } catch (error) {
    console.error('Error fetching vacation balance:', error);
    res.status(500).json({ success: false, error: '获取假期余额失败' });
  }
});

app.post('/api/requests/leave', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const { start_date, end_date, type, reason } = req.body;
    if (!authUser || !start_date || !end_date || !type) return res.status(400).json({ error: '参数缺失' });
    const result = db.prepare('INSERT INTO leave_requests (employee_id, type, start_date, end_date, reason, status) VALUES (?, ?, ?, ?, ?, ?)').run(authUser.id, type, start_date, end_date, reason || null, 'pending');
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (error) {
    console.error('Error submitting leave request:', error);
    res.status(500).json({ error: '提交请假失败' });
  }
});

app.post('/api/requests/correction', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const { correction_date, correction_time, reason } = req.body;
    if (!authUser || !correction_date || !correction_time) return res.status(400).json({ error: '参数缺失' });
    const result = db.prepare('INSERT INTO correction_requests (employee_id, correction_date, correction_time, reason, status) VALUES (?, ?, ?, ?, ?)').run(authUser.id, correction_date, correction_time, reason || null, 'pending');
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (error) {
    console.error('Error submitting correction request:', error);
    res.status(500).json({ error: '提交补卡失败' });
  }
});

app.post('/api/requests/early-leave', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const { date, planned_leave_time, reason } = req.body;
    if (!authUser || !date || !planned_leave_time) {
      return res.status(400).json({ error: '请填写早退日期与预计离司时间' });
    }
    const dateKey = dayjs(date).format('YYYY-MM-DD');
    const leaveTime = dayjs(planned_leave_time, ['HH:mm:ss', 'HH:mm']).format('HH:mm:ss');
    const rules = getAttendanceRules();
    if (!dayjs(leaveTime, 'HH:mm:ss').isBefore(dayjs(rules.workEndTime, 'HH:mm:ss'))) {
      return res.status(400).json({ error: '预计离司时间须早于标准下班时间' });
    }
    const dup = db.prepare(`
      SELECT id FROM early_leave_requests
      WHERE employee_id = ? AND date = ? AND status IN ('pending', 'approved')
      LIMIT 1
    `).get(authUser.id, dateKey);
    if (dup) {
      return res.status(400).json({ error: '该日期已有待审或已通过的早退申请' });
    }
    const result = db
      .prepare(
        `INSERT INTO early_leave_requests (employee_id, date, planned_leave_time, reason, status)
         VALUES (?, ?, ?, ?, 'pending')`,
      )
      .run(authUser.id, dateKey, leaveTime, reason || null);
    res.json({ success: true, id: result.lastInsertRowid, message: '早退申请已提交，待管理员审批' });
  } catch (error) {
    console.error('Error submitting early leave request:', error);
    res.status(500).json({ error: '提交早退申请失败' });
  }
});

const handleClockPunchRequest = (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = authUser?.role === 'employee' ? authUser.id : req.body.employee_id;
    const punchType = req.body.punchType || req.body.type || req.body.clock_type || 'in';

    if (!employeeId) {
      return res.status(400).json({ error: '缺少员工ID' });
    }

    const employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId);
    if (!employee) {
      return res.status(404).json({ error: '员工不存在' });
    }

    const result = processAttendancePunch(employeeId, punchType === 'out' ? 'out' : 'in', {
      punchTime: req.body.punchTime,
      punchDate: req.body.punchDate,
    });
    res.json(result);
  } catch (error) {
    console.error('Error clocking attendance:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ error: error.message || '打卡失败' });
  }
};

app.post('/api/attendance/clock-in-out', authenticateToken, handleClockPunchRequest);

/** 小程序上班打卡（携带 GPS 定位与客户端时间） */
app.post('/api/attendance/clockIn', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = Number(req.body.employeeId || req.body.employee_id || authUser?.id);
    const { location, clockTime } = req.body || {};

    if (!employeeId) {
      return res.status(400).json({ success: false, error: '缺少员工ID' });
    }
    if (authUser?.role === 'employee' && Number(authUser.id) !== employeeId) {
      return res.status(403).json({ success: false, error: '只能为自己打卡' });
    }

    let punchDate;
    let punchTime;
    if (clockTime) {
      const parsed = dayjs(String(clockTime).trim(), ['YYYY-MM-DD HH:mm:ss', 'YYYY-MM-DD HH:mm'], true);
      if (parsed.isValid()) {
        punchDate = parsed.format('YYYY-MM-DD');
        punchTime = parsed.format('HH:mm:ss');
      }
    }

    const result = processAttendancePunch(employeeId, 'in', { punchDate, punchTime });
    if (location && result.record?.id) {
      db.prepare('UPDATE attendance SET remark = ? WHERE id = ?').run(String(location), result.record.id);
      result.record.remark = String(location);
    } else if (location && result.record) {
      result.record.remark = String(location);
    }

    res.json({
      ...result,
      message: result.message || '打卡数据已同步至云端',
    });
  } catch (error) {
    console.error('Error in mp clockIn:', error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({ success: false, error: error.message || '打卡失败' });
  }
});

app.post('/api/attendance/clock', authenticateToken, handleClockPunchRequest);

// API 接口：手动修正打卡时间
app.post('/api/attendance/update', authenticateToken, requireAdmin, (req, res) => {
  try {
    console.log('接收到的数据:', req.body);
    const { employee_id, date, clock_type, time } = req.body;
    
    if (!employee_id || !date || !clock_type || !time) {
      return res.status(400).json({ error: '缺少必要参数' });
    }
    
    if (!['in', 'out'].includes(clock_type)) {
      return res.status(400).json({ error: 'clock_type参数错误，应为in或out' });
    }

    const punchTarget = db.prepare('SELECT id, name, role FROM employees WHERE id = ?').get(employee_id);
    if (!isAttendanceEligibleEmployee(punchTarget)) {
      return res.status(400).json({ success: false, message: '系统管理员不参与考勤业务' });
    }
    
    const checkAttendance = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?');
    const existingRecord = checkAttendance.get(employee_id, date);

    const { workStartTime, workEndTime, gracePeriodMinutes } = getEmployeeWorkSchedule(employee_id);
    const formattedTime = dayjs(time, 'HH:mm:ss').format('HH:mm:ss');
    let statusIn;
    let statusOut;
    let mergedStatus;
    if (clock_type === 'in') {
      ({ statusIn, status: mergedStatus } = applyClockInStatus(
        formattedTime,
        workStartTime,
        gracePeriodMinutes,
        existingRecord?.status_out,
      ));
    } else {
      ({ statusOut, status: mergedStatus } = applyClockOutStatus(
        employee_id,
        date,
        formattedTime,
        workEndTime,
        existingRecord?.status_in,
      ));
    }

    const operator = resolveOperator(req);
    let record;
    const beforeDetail = existingRecord || null;
    if (existingRecord) {
      if (clock_type === 'in') {
        db.prepare('UPDATE attendance SET clock_in = ?, status_in = ?, status = ? WHERE id = ?').run(
          formattedTime,
          statusIn,
          mergedStatus,
          existingRecord.id,
        );
        record = {
          ...existingRecord,
          clock_in: formattedTime,
          status_in: statusIn,
          status: mergedStatus,
        };
      } else {
        db.prepare('UPDATE attendance SET clock_out = ?, status_out = ?, status = ? WHERE id = ?').run(
          formattedTime,
          statusOut,
          mergedStatus,
          existingRecord.id,
        );
        record = {
          ...existingRecord,
          clock_out: formattedTime,
          status_out: statusOut,
          status: mergedStatus,
        };
      }
    } else if (clock_type === 'in') {
      const result = db
        .prepare(
          'INSERT INTO attendance (employee_id, date, clock_in, status_in, status) VALUES (?, ?, ?, ?, ?)',
        )
        .run(employee_id, date, formattedTime, statusIn, mergedStatus);
      record = {
        id: result.lastInsertRowid,
        employee_id,
        date,
        clock_in: formattedTime,
        status_in: statusIn,
        status: mergedStatus,
        clock_out: null,
        status_out: null,
      };
    } else {
      const result = db
        .prepare(
          'INSERT INTO attendance (employee_id, date, clock_out, status_out, status) VALUES (?, ?, ?, ?, ?)',
        )
        .run(employee_id, date, formattedTime, statusOut, mergedStatus);
      record = {
        id: result.lastInsertRowid,
        employee_id,
        date,
        clock_in: null,
        clock_out: formattedTime,
        status_out: statusOut,
        status: mergedStatus,
        status_in: null,
      };
    }
    
    writeAuditLog(operator, 'manual_update_attendance', beforeDetail, record);
    res.json({ success: true, message: '修正成功', record });
  } catch (error) {
    console.error('Error updating attendance:', error);
    res.status(500).json({ error: '修正失败' });
  }
});

// API 接口：手动补录考勤
app.post('/api/attendance/manual-record', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { employee_id, time, date } = req.body;
    
    if (!employee_id || !time) {
      return res.status(400).json({ error: '缺少必要参数' });
    }
    
    const recordDate = date || new Date().toISOString().split('T')[0];
    const formattedTime = dayjs(time, ['HH:mm:ss', 'HH:mm']).format('HH:mm:ss');

    const checkAttendance = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?');
    const existingRecord = checkAttendance.get(employee_id, recordDate);
    const { workStartTime, gracePeriodMinutes } = getEmployeeWorkSchedule(employee_id);
    const { statusIn, status } = applyClockInStatus(
      formattedTime,
      workStartTime,
      gracePeriodMinutes,
      existingRecord?.status_out,
    );

    let record;
    if (existingRecord) {
      const updateAttendance = db.prepare('UPDATE attendance SET clock_in = ?, status_in = ?, status = ? WHERE id = ?');
      updateAttendance.run(formattedTime, statusIn, status, existingRecord.id);
      record = {
        ...existingRecord,
        clock_in: formattedTime,
        status_in: statusIn,
        status,
      };
    } else {
      const insertAttendance = db.prepare('INSERT INTO attendance (employee_id, date, clock_in, status_in, status) VALUES (?, ?, ?, ?, ?)');
      const result = insertAttendance.run(employee_id, recordDate, formattedTime, statusIn, status);
      record = {
        id: result.lastInsertRowid,
        employee_id,
        date: recordDate,
        clock_in: formattedTime,
        status_in: statusIn,
        status,
        clock_out: null,
        status_out: null
      };
    }
    
    res.json({ success: true, message: '考勤补录成功', record });
  } catch (error) {
    console.error('Error manual recording attendance:', error);
    res.status(500).json({ error: '考勤补录失败' });
  }
});

// API 接口：批量运维（答辩演示：一键打卡 / 迟到 / 重置）
app.post('/api/attendance/batch-action', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { action, date } = req.body || {};
    const targetDate = dayjs(date || dayjs().format('YYYY-MM-DD')).format('YYYY-MM-DD');
    if (!dayjs(targetDate).isValid()) {
      return res.status(400).json({ success: false, error: 'date 格式无效，应为 YYYY-MM-DD' });
    }

    const allowed = ['checkIn', 'late', 'reset'];
    if (!allowed.includes(String(action))) {
      return res.status(400).json({
        success: false,
        error: 'action 无效，允许值：checkIn / late / reset',
      });
    }

    ensureAttendanceColumns();
    const employees = db.prepare(`SELECT id FROM employees WHERE ${EMPLOYEE_ONLY_WHERE}`).all();
    if (!employees.length) {
      return res.json({
        success: true,
        message: '没有可操作的员工',
        action,
        date: targetDate,
        affectedCount: 0,
      });
    }

    const clockInTime = '09:00:00';
    const clockOutTime = '18:00:00';
    const lateClockInTime = '09:15:00';
    const findRow = db.prepare('SELECT id FROM attendance WHERE employee_id = ? AND date = ?');
    const updateNormal = db.prepare(`
      UPDATE attendance
      SET clock_in = ?, clock_out = ?, status_in = '正常', status_out = '正常', status = '正常'
      WHERE id = ?
    `);
    const insertNormal = db.prepare(`
      INSERT INTO attendance (employee_id, date, clock_in, clock_out, status_in, status_out, status)
      VALUES (?, ?, ?, ?, '正常', '正常', '正常')
    `);
    const updateLate = db.prepare(`
      UPDATE attendance
      SET clock_in = ?, clock_out = NULL, status_in = '迟到', status_out = NULL, status = '迟到'
      WHERE id = ?
    `);
    const insertLate = db.prepare(`
      INSERT INTO attendance (employee_id, date, clock_in, clock_out, status_in, status_out, status)
      VALUES (?, ?, ?, NULL, '迟到', NULL, '迟到')
    `);
    const deleteByDate = db.prepare('DELETE FROM attendance WHERE date = ?');

    let affectedCount = 0;

    if (action === 'reset') {
      const result = deleteByDate.run(targetDate);
      affectedCount = result.changes;
      writeAuditLog(resolveOperator(req), 'batch_reset_attendance', { date: targetDate }, { affectedCount });
      return res.json({
        success: true,
        message: `已清空 ${targetDate} 的全部考勤记录（${affectedCount} 条）`,
        action,
        date: targetDate,
        affectedCount,
      });
    }

    const tx = db.transaction((items, mode) => {
      let count = 0;
      items.forEach(({ id: employeeId }) => {
        const existing = findRow.get(employeeId, targetDate);
        if (mode === 'checkIn') {
          if (existing) {
            updateNormal.run(clockInTime, clockOutTime, existing.id);
          } else {
            insertNormal.run(employeeId, targetDate, clockInTime, clockOutTime);
          }
        } else if (mode === 'late') {
          if (existing) {
            updateLate.run(lateClockInTime, existing.id);
          } else {
            insertLate.run(employeeId, targetDate, lateClockInTime);
          }
        }
        count += 1;
      });
      return count;
    });

    affectedCount = tx(employees, action);
    const actionLabel = action === 'checkIn' ? '全员正常打卡' : '全员设置为迟到';
    writeAuditLog(resolveOperator(req), `batch_${action}_attendance`, { date: targetDate }, { affectedCount });

    res.json({
      success: true,
      message: `${targetDate} ${actionLabel}完成，共处理 ${affectedCount} 人`,
      action,
      date: targetDate,
      affectedCount,
    });
  } catch (error) {
    console.error('Error in batch attendance action:', error);
    res.status(500).json({ success: false, error: error.message || '批量操作失败' });
  }
});

// API 接口：重置考勤记录
app.post('/api/attendance/reset', authenticateToken, requireAdmin, (req, res) => {
  try {
    console.log('重置请求体:', req.body);
    const { employee_id, date } = req.body;
    
    // 严格校验参数
    if (!employee_id || !date) {
      console.log('缺失必要参数:', { employee_id, date });
      return res.status(400).json({ error: '缺失必要参数' });
    }
    
    console.log('执行重置, 参数为:', employee_id, date);
    
    // 重置前补齐考勤表必要字段
    ensureAttendanceColumns();
    
    const beforeRecord = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?').get(employee_id, date) || null;
    // 规范重置逻辑：确保SQL语句和参数完全对应
    const sql = `
      UPDATE attendance
      SET clock_in = NULL,
          clock_out = NULL,
          status_in = NULL,
          status_out = NULL,
          status = '未打卡'
      WHERE employee_id = ? AND date = ?
    `;
    const resetAttendance = db.prepare(sql);
    
    try {
      console.log('执行SQL:', sql);
      console.log('参数:', [employee_id, date]);
      const result = resetAttendance.run(employee_id, date);
      console.log('重置结果:', result);
      
      // 如果没有找到记录，创建一个新的未打卡记录
      if (result.changes === 0) {
        console.log('没有找到记录，创建新记录');
        const insertAttendance = db.prepare(`
          INSERT INTO attendance (employee_id, date, clock_in, clock_out, status_in, status_out, status)
          VALUES (?, ?, NULL, NULL, NULL, NULL, ?)
        `);
        const insertResult = insertAttendance.run(employee_id, date, '未打卡');
        console.log('创建新记录结果:', insertResult);
      }
      const afterRecord = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?').get(employee_id, date) || null;
      writeAuditLog(resolveOperator(req), 'reset_attendance', beforeRecord, afterRecord);
      res.json({ success: true, message: '考勤记录重置成功' });
    } catch (sqlError) {
      console.error('SQL执行错误:', sqlError.message);
      res.status(500).json({ error: sqlError.message });
    }
  } catch (error) {
    console.error('重置失败详情:', error.message);
    console.error('完整错误:', error);
    res.status(500).json({ error: error.message });
  }
});

// 根路径路由 - API 说明书
app.get('/', (req, res) => {
  // 计算运行时长
  const uptime = process.uptime();
  const uptimeSeconds = Math.floor(uptime);
  
  // 获取当前服务器时间
  const currentTime = new Date().toLocaleString('zh-CN');
  
  // 获取员工数量
  const getEmployeeCount = db.prepare('SELECT COUNT(*) as count FROM employees');
  const employeeCount = getEmployeeCount.get().count;
  
  const html = `
    <!DOCTYPE html>
    <html lang="zh-CN">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>企业考勤管理系统 - API 文档</title>
      <style>
        body { font-family: 'Courier New', monospace; background-color: #1a1a1a; color: #00ff00; margin: 0; padding: 20px; }
        .terminal { max-width: 800px; margin: 0 auto; background-color: #000; padding: 20px; border-radius: 5px; box-shadow: 0 0 10px rgba(0, 255, 0, 0.5); }
        h1, h2 { color: #00ff00; text-align: center; }
        ul { list-style-type: none; padding: 0; }
        li { margin: 10px 0; padding-left: 20px; position: relative; }
        li:before { content: '>'; position: absolute; left: 0; }
        table { width: 100%; border-collapse: collapse; margin-top: 20px; }
        th, td { border: 1px solid #00ff00; padding: 8px; text-align: left; }
        th { background-color: #333; }
        .status-indicator { display: inline-block; width: 10px; height: 10px; background-color: #00ff00; border-radius: 50%; margin-right: 10px; animation: blink 1s infinite; }
        @keyframes blink { 0% { opacity: 1; } 50% { opacity: 0.5; } 100% { opacity: 1; } }
        .button { display: inline-block; background-color: #00ff00; color: #1a1a1a; padding: 10px 20px; text-decoration: none; font-weight: bold; border-radius: 5px; margin-top: 20px; }
      </style>
    </head>
    <body>
      <div class="terminal">
        <h1>企业考勤管理系统 - API 文档</h1>
        
        <h2>系统状态</h2>
        <ul>
          <li><span class="status-indicator"></span>Server Status: ONLINE</li>
          <li>数据库状态: 在线</li>
          <li>员工数据条数: ${employeeCount}</li>
          <li>运行时长: ${uptimeSeconds} 秒</li>
          <li>当前时间: ${currentTime}</li>
        </ul>
        
        <h2>API 接口文档</h2>
        <table>
          <tr><th>接口路径</th><th>请求方式</th><th>功能描述</th><th>参数说明</th></tr>
          <tr><td>/api/login</td><td>POST</td><td>用户登录并获取 Token</td><td>username, password</td></tr>
          <tr><td>/api/employees</td><td>GET</td><td>获取所有员工</td><td>search, department</td></tr>
          <tr><td>/api/employees</td><td>POST</td><td>添加新员工</td><td>name, position, department, hire_date</td></tr>
          <tr><td>/api/employees/:id</td><td>PUT</td><td>更新员工信息</td><td>name, position, department, hire_date</td></tr>
          <tr><td>/api/employees/:id</td><td>DELETE</td><td>删除员工</td><td>id (路径参数)</td></tr>
          <tr><td>/api/employees/:id/avatar</td><td>POST</td><td>上传员工头像</td><td>avatar (文件)</td></tr>
          <tr><td>/api/statistics</td><td>GET</td><td>获取一般统计数据</td><td>无</td></tr>
          <tr><td>/api/stats</td><td>GET</td><td>获取详细统计数据</td><td>无</td></tr>
          <tr><td>/api/export</td><td>GET</td><td>导出员工数据到 Excel</td><td>无</td></tr>
          <tr><td>/api/attendance</td><td>GET</td><td>获取考勤列表</td><td>date, department</td></tr>
          <tr><td>/api/attendance/clock</td><td>POST</td><td>员工打卡</td><td>employee_id</td></tr>
          <tr><td>/api/attendance/today</td><td>GET</td><td>获取今日打卡记录</td><td>employee_id</td></tr>
          <tr><td>/api/attendance/update</td><td>POST</td><td>手动修正打卡时间</td><td>employee_id, date, clock_type, time</td></tr>
          <tr><td>/api/attendance/manual-record</td><td>POST</td><td>手动补录考勤</td><td>employee_id, time, date</td></tr>
          <tr><td>/api/attendance/reset</td><td>POST</td><td>重置考勤记录</td><td>employee_id, date</td></tr>
        </table>
        
        <a href="http://localhost:5173" class="button">进入管理系统界面</a>
      </div>
    </body>
    </html>
  `;
  
  res.send(html);
});

// ========== 考勤异常申诉 ==========
const APPEALABLE_STATUSES = ['迟到', '未打卡', '异常早退', '早退'];

const isAppealableStatus = (status) => APPEALABLE_STATUSES.includes(status);

const getAttendanceRowForAppeal = (employeeId, attendanceId, dateStr) => {
  if (attendanceId) {
    const byId = db.prepare('SELECT * FROM attendance WHERE id = ? AND employee_id = ?').get(attendanceId, employeeId);
    if (byId) return byId;
  }
  return db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND DATE(date) = DATE(?)').get(employeeId, dateStr) || null;
};

const validateAppealSubmission = (employeeId, dateStr, attendanceId = null) => {
  const employee = db.prepare('SELECT id, status FROM employees WHERE id = ?').get(employeeId);
  if (!employee) {
    const error = new Error('员工不存在');
    error.statusCode = 404;
    throw error;
  }
  if (isEmployeeAttendanceExempt(employee.status || EMPLOYEE_STATUS.NORMAL)) {
    const error = new Error('当前处于休假/产假状态，无需申诉');
    error.statusCode = 400;
    throw error;
  }
  if (!dateStr || !dayjs(dateStr).isValid()) {
    const error = new Error('申诉日期无效');
    error.statusCode = 400;
    throw error;
  }
  if (!checkIsWorkDay(dateStr)) {
    const error = new Error('非工作日不可发起考勤申诉');
    error.statusCode = 400;
    throw error;
  }
  if (hasApprovedLeaveOnDate(employeeId, dateStr)) {
    const error = new Error('该日期已有批准请假，不可申诉');
    error.statusCode = 400;
    throw error;
  }

  const pendingSameDay = db.prepare(`
    SELECT id FROM attendance_appeals
    WHERE employee_id = ? AND DATE(date) = DATE(?) AND status = 'pending'
    LIMIT 1
  `).get(employeeId, dateStr);
  if (pendingSameDay) {
    const error = new Error('该日期已有待审核的申诉，请勿重复提交');
    error.statusCode = 400;
    throw error;
  }

  const attendanceRow = getAttendanceRowForAppeal(employeeId, attendanceId, dateStr);
  const displayStatus = resolveAttendanceDisplayStatus(dateStr, employeeId, attendanceRow);
  if (displayStatus === '未打卡' && !attendanceRow) {
    const error = new Error('该日期暂无有效考勤记录，无法发起未打卡申诉');
    error.statusCode = 400;
    throw error;
  }
  if (!isAppealableStatus(displayStatus)) {
    const error = new Error('仅支持对迟到、未打卡、早退等异常考勤发起申诉');
    error.statusCode = 400;
    throw error;
  }

  return { displayStatus, attendanceRow };
};

const createAttendanceAppeal = (employeeId, dateStr, reason, attendanceId = null) => {
  const trimmedReason = String(reason || '').trim();
  if (!trimmedReason) {
    const error = new Error('请填写申诉原因');
    error.statusCode = 400;
    throw error;
  }

  const { displayStatus, attendanceRow } = validateAppealSubmission(employeeId, dateStr, attendanceId);
  const result = db.prepare(`
    INSERT INTO attendance_appeals (employee_id, attendance_id, date, reason, original_status, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).run(
    employeeId,
    attendanceRow?.id || null,
    dateStr,
    trimmedReason,
    displayStatus,
    new Date().toISOString(),
  );

  return {
    success: true,
    code: 200,
    msg: '申诉已提交，等待行政审核',
    message: '申诉已提交，等待行政审核',
    id: result.lastInsertRowid,
    data: { id: result.lastInsertRowid },
  };
};

const resolveAttendanceForAppeal = (employeeId, attendanceId, date) => {
  const row = getAttendanceRowForAppeal(employeeId, attendanceId, date);
  if (!row) {
    const error = new Error('未找到对应日期的考勤记录，请重新检测异常后再申诉');
    error.statusCode = 400;
    throw error;
  }
  return row;
};

const getAppealDisplayStatus = (employeeId, date, attendanceRow) =>
  resolveAttendanceDisplayStatus(date, employeeId, attendanceRow);

/** 扫描最近可申诉的异常考勤（从近到远取最新一条） */
const findLatestAppealableException = (employeeId, today = dayjs()) => {
  const employee = db.prepare('SELECT id, status FROM employees WHERE id = ?').get(employeeId);
  if (!employee) return null;
  if (isEmployeeAttendanceExempt(employee.status || EMPLOYEE_STATUS.NORMAL)) return null;

  let cursor = today.startOf('day');
  for (let i = 0; i < 90; i += 1) {
    const dateKey = cursor.format('YYYY-MM-DD');
    if (isStrictlyFutureDate(dateKey, today)) break;
    if (!checkIsWorkDay(dateKey) || hasApprovedLeaveOnDate(employeeId, dateKey)) {
      cursor = cursor.subtract(1, 'day');
      continue;
    }

    const pendingAppeal = db.prepare(`
      SELECT id FROM attendance_appeals
      WHERE employee_id = ? AND DATE(date) = DATE(?) AND status = 'pending'
      LIMIT 1
    `).get(employeeId, dateKey);
    if (pendingAppeal || hasApprovedAppealOnDate(employeeId, dateKey)) {
      cursor = cursor.subtract(1, 'day');
      continue;
    }

    const attendanceRow = db.prepare(`
      SELECT * FROM attendance WHERE employee_id = ? AND DATE(date) = DATE(?)
    `).get(employeeId, dateKey);
    const displayStatus = resolveAttendanceDisplayStatus(dateKey, employeeId, attendanceRow);

    if (displayStatus === '未打卡' && !attendanceRow) {
      cursor = cursor.subtract(1, 'day');
      continue;
    }

    if (isAppealableStatus(displayStatus)) {
      return {
        exceptionDate: dateKey,
        exceptionType: displayStatus,
        attendanceId: attendanceRow?.id || null,
      };
    }

    cursor = cursor.subtract(1, 'day');
  }
  return null;
};

app.get('/api/attendance/check-status', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = Number(req.query.employeeId || req.query.employee_id || authUser?.id);
    if (!employeeId) {
      return sendMpSafeError(res, 400, '缺少 employeeId 参数');
    }
    if (authUser?.role === 'employee' && Number(authUser.id) !== employeeId) {
      return sendMpSafeError(res, 403, '无权查看他人考勤状态');
    }

    const exception = findLatestAppealableException(employeeId);
    if (!exception) {
      return res.json({
        success: true,
        code: 200,
        msg: 'ok',
        data: {
          hasException: false,
          message: '您的考勤状态正常，无需申诉',
        },
      });
    }

    return res.json({
      success: true,
      code: 200,
      msg: 'ok',
      data: {
        hasException: true,
        exceptionDate: exception.exceptionDate,
        exceptionType: exception.exceptionType,
        attendanceId: exception.attendanceId,
        message: `检测到 ${exception.exceptionDate} 存在「${exception.exceptionType}」异常，可发起申诉`,
      },
    });
  } catch (error) {
    console.error('Error checking attendance status:', error);
    res.status(500).json({ success: false, error: '检测考勤状态失败' });
  }
});

app.post('/api/applications/appeal', authenticateToken, (req, res, next) => {
  const tx = db.transaction((employeeId, attendanceId, date, reason) =>
    createAttendanceAppeal(employeeId, date, reason, attendanceId),
  );

  try {
    const authUser = req.user || resolveAuthUser(req);
    const employeeId = Number(req.body?.employeeId || req.query?.employeeId || authUser?.id);
    const rawDate = req.body?.exceptionDate ?? req.query?.exceptionDate ?? req.body?.date ?? req.query?.date;
    const exceptionDate = dayjs(rawDate).isValid()
      ? dayjs(rawDate).format('YYYY-MM-DD')
      : String(rawDate || '').trim();
    const appealReason = String(
      req.body?.appealReason || req.body?.reason || req.query?.appealReason || req.query?.reason || '',
    ).trim();
    const attendanceId = req.body?.attendanceId || req.query?.attendanceId
      ? Number(req.body?.attendanceId || req.query?.attendanceId)
      : null;

    if (!employeeId || !exceptionDate || !appealReason) {
      return sendMpSafeError(res, 400, '缺少必要参数：employeeId、exceptionDate、appealReason');
    }
    if (authUser?.role === 'employee' && Number(authUser.id) !== employeeId) {
      return sendMpSafeError(res, 403, '只能为自己提交申诉');
    }

    const result = tx(employeeId, attendanceId, exceptionDate, appealReason);
    return res.json(result);
  } catch (error) {
    next(error);
  }
});

const handleAttendanceAppeal = (appealId, action, operator) => {
  const allowedActions = ['approved', 'rejected'];
  if (!allowedActions.includes(action)) {
    const error = new Error('无效的处理动作');
    error.statusCode = 400;
    throw error;
  }

  const appeal = db.prepare('SELECT * FROM attendance_appeals WHERE id = ?').get(appealId);
  if (!appeal) {
    const error = new Error('申诉记录不存在');
    error.statusCode = 404;
    throw error;
  }

  if (appeal.status !== 'pending') {
    return { success: false, message: '该申诉已被处理' };
  }

  const updateResult = db.prepare(`
    UPDATE attendance_appeals SET status = ? WHERE id = ? AND status = 'pending'
  `).run(action, appealId);

  if (updateResult.changes === 0) {
    return { success: false, message: '该申诉已被处理' };
  }

  if (action === 'approved') {
    const remarkNote = '管理员审批通过申诉';
    const attendanceId = appeal.attendance_id;
    const attRow = attendanceId
      ? db.prepare('SELECT * FROM attendance WHERE id = ?').get(attendanceId)
      : db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND DATE(date) = DATE(?)').get(
          appeal.employee_id,
          appeal.date,
        );
    const mergedRemark = attRow?.remark ? `${attRow.remark}; ${remarkNote}` : remarkNote;
    const targetId = attendanceId || attRow?.id;
    if (targetId) {
      db.prepare(`
        UPDATE attendance
        SET status = '正常',
            status_in = '正常',
            status_out = '正常',
            remark = ?
        WHERE id = ?
      `).run(mergedRemark, targetId);
    } else {
      db.prepare(`
        INSERT INTO attendance (employee_id, date, status, status_in, status_out, remark)
        VALUES (?, ?, '正常', '正常', '正常', ?)
      `).run(appeal.employee_id, appeal.date, remarkNote);
    }
  }

  writeAuditLog(operator, 'handle_appeal', { appealId, status: 'pending' }, { appealId, action, employee_id: appeal.employee_id, date: appeal.date });

  const dateLabel = formatNoticeDateLabel(appeal.date);
  if (action === 'approved') {
    insertEmployeeNotification(
      appeal.employee_id,
      '【审批结果】考勤异常申诉',
      `您的${dateLabel}考勤申诉已被管理员批准，考勤已更新，薪资将重新核算。`,
      'approval',
    );
  } else {
    insertEmployeeNotification(
      appeal.employee_id,
      '【审批结果】考勤异常申诉',
      `您的${dateLabel}考勤申诉已被管理员拒绝，如有疑问请联系人事。`,
      'approval',
    );
  }

  return {
    success: true,
    message: action === 'approved' ? '申诉已通过，考勤状态已更新' : '申诉已拒绝',
  };
};

// ========== 早退申请审批 ==========

const upgradeAttendanceAfterEarlyLeaveApproval = (employeeId, dateStr) => {
  const att = db.prepare('SELECT * FROM attendance WHERE employee_id = ? AND date = ?').get(employeeId, dateStr);
  if (!att?.clock_out) return;
  const shift = getEmployeeShift(employeeId);
  const endTime = shift?.end_time || getAttendanceRules().workEndTime;
  if (!dayjs(att.clock_out, 'HH:mm:ss').isBefore(dayjs(endTime, 'HH:mm:ss'))) return;
  const status = mergeAttendanceStatus(att.status_in, '已审批早退');
  db.prepare('UPDATE attendance SET status_out = ?, status = ? WHERE id = ?').run('已审批早退', status, att.id);
};

const handleEarlyLeaveRequest = (requestId, action, operator) => {
  const normalized = action === 'approved' || action === 'rejected' ? action : null;
  if (!normalized) {
    const error = new Error('action 必须为 approved 或 rejected');
    error.statusCode = 400;
    throw error;
  }

  const request = db.prepare('SELECT * FROM early_leave_requests WHERE id = ?').get(requestId);
  if (!request) {
    const error = new Error('早退申请不存在');
    error.statusCode = 404;
    throw error;
  }
  if (request.status !== 'pending') {
    return { success: false, message: '该早退申请已被处理' };
  }

  const updateResult = db
    .prepare(`UPDATE early_leave_requests SET status = ? WHERE id = ? AND status = 'pending'`)
    .run(normalized, requestId);
  if (updateResult.changes === 0) {
    return { success: false, message: '该早退申请已被处理' };
  }

  if (normalized === 'approved') {
    upgradeAttendanceAfterEarlyLeaveApproval(request.employee_id, request.date);
  }

  writeAuditLog(
    operator,
    normalized === 'approved' ? 'approve_early_leave' : 'reject_early_leave',
    { requestId, status: 'pending' },
    { requestId, status: normalized, employee_id: request.employee_id, date: request.date },
  );

  const dateLabel = formatNoticeDateLabel(request.date);
  if (normalized === 'approved') {
    insertEmployeeNotification(
      request.employee_id,
      '【审批结果】早退申请',
      `您的${dateLabel}早退申请已被管理员批准，当日考勤已更新。`,
      'approval',
    );
  } else {
    insertEmployeeNotification(
      request.employee_id,
      '【审批结果】早退申请',
      `您的${dateLabel}早退申请已被管理员拒绝，如有疑问请联系人事。`,
      'approval',
    );
  }

  return {
    success: true,
    message: normalized === 'approved' ? '早退申请已通过，当日早退记为正常' : '早退申请已拒绝',
  };
};

app.get('/api/admin/early-leave', authenticateToken, requireAdmin, (req, res) => {
  try {
    const status = String(req.query.status || 'pending');
    const rows = db
      .prepare(
        `
      SELECT el.*, e.name AS employee_name, e.department AS employee_department, e.position AS employee_position
      FROM early_leave_requests el
      JOIN employees e ON e.id = el.employee_id
      WHERE el.status = ?
      ORDER BY el.id DESC
    `,
      )
      .all(status);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching early leave requests:', error);
    res.status(500).json({ error: '获取早退申请失败' });
  }
});

app.post('/api/admin/early-leave/:id/handle', authenticateToken, requireAdmin, (req, res, next) => {
  const tx = db.transaction((requestId, action) => {
    const operator = resolveOperator(req);
    return handleEarlyLeaveRequest(requestId, action, operator);
  });
  try {
    const requestId = Number(req.params.id || req.body?.id);
    const action = normalizeAuditAction(req.body?.action ?? req.query?.action);
    if (!requestId || !action) {
      return sendMpSafeError(res, 400, '缺少早退申请 ID 或 action（approved/rejected）');
    }
    const result = tx(requestId, action);
    return res.json(result);
  } catch (error) {
    next(error);
  }
});

// ========== 加班申请与补贴结算 ==========

const handleOvertimeRequest = (overtimeId, action, operator) => {
  const normalized = action === 'approved' || action === 'rejected' ? action : null;
  if (!normalized) {
    const error = new Error('action 必须为 approved 或 rejected');
    error.statusCode = 400;
    throw error;
  }

  const request = db.prepare('SELECT * FROM overtime_requests WHERE id = ?').get(overtimeId);
  if (!request) {
    const error = new Error('加班申请不存在');
    error.statusCode = 404;
    throw error;
  }

  if (request.status !== 'pending') {
    return { success: false, message: '该加班申请已被处理' };
  }

  const updateResult = db.prepare(`
    UPDATE overtime_requests SET status = ? WHERE id = ? AND status = 'pending'
  `).run(normalized, overtimeId);

  if (updateResult.changes === 0) {
    return { success: false, message: '该加班申请已被处理' };
  }

  if (normalized === 'approved') {
    const year = dayjs(request.date).year();
    if (request.type === 'flex') {
      addFlexLeaveBalanceHours(request.employee_id, Number(request.duration), year);
    }
  }

  writeAuditLog(
    operator,
    normalized === 'approved' ? 'approve_overtime' : 'reject_overtime',
    { overtimeId, status: 'pending' },
    {
      overtimeId,
      action: normalized,
      employee_id: request.employee_id,
      date: request.date,
      duration: request.duration,
      type: request.type,
    },
  );

  const typeLabel = request.type === 'flex' ? '调休' : '加班费';
  const dateLabel = formatNoticeDateLabel(request.date);
  if (normalized === 'approved') {
    insertEmployeeNotification(
      request.employee_id,
      '【审批结果】加班申请',
      `您的${dateLabel}加班申请已被管理员批准，补偿方式：${typeLabel}。`,
      'approval',
    );
  } else {
    insertEmployeeNotification(
      request.employee_id,
      '【审批结果】加班申请',
      `您的${dateLabel}加班申请已被管理员拒绝，如有疑问请联系人事。`,
      'approval',
    );
  }

  return {
    success: true,
    message:
      normalized === 'approved'
        ? `已通过，补偿方式：${typeLabel}${request.type === 'flex' ? `，已增加 ${request.duration} 小时调休额度` : ''}`
        : '加班申请已拒绝',
  };
};

app.post('/api/employee/overtime', authenticateToken, (req, res, next) => {
  const tx = db.transaction((employeeId, date, duration, type, reason) => {
    if (!date || !duration || !type) {
      const error = new Error('请填写加班日期、时长与补偿方式');
      error.statusCode = 400;
      throw error;
    }
    if (!['flex', 'cash'].includes(type)) {
      const error = new Error('补偿方式无效');
      error.statusCode = 400;
      throw error;
    }
    const hours = Number(duration);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
      const error = new Error('加班时长需在 0~24 小时之间');
      error.statusCode = 400;
      throw error;
    }

    const duplicate = db.prepare(`
      SELECT id FROM overtime_requests
      WHERE employee_id = ? AND DATE(date) = DATE(?)
        AND status IN ('pending', 'approved')
      LIMIT 1
    `).get(employeeId, date);

    if (duplicate) {
      const error = new Error('该日期已提交过加班申请，请勿重复提交');
      error.statusCode = 400;
      throw error;
    }

    const holidayOvertime = isHolidayOvertimeDate(date);
    const result = db.prepare(`
      INSERT INTO overtime_requests (employee_id, date, duration, type, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?)
    `).run(employeeId, date, hours, type, reason?.trim() || null, new Date().toISOString());

    return {
      success: true,
      id: result.lastInsertRowid,
      isHolidayOvertime: holidayOvertime,
      message: holidayOvertime
        ? '节假日加班申请已提交（审批通过后按双倍加班费/调休系数结算）'
        : '加班申请已提交，等待行政审批',
    };
  });

  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser || authUser.role !== 'employee') {
      return res.status(403).json({ error: '仅员工可提交加班申请' });
    }
    const { date, duration, type, reason } = req.body;
    const result = tx(authUser.id, date, duration, type, reason);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/overtime', authenticateToken, requireAdmin, (req, res) => {
  try {
    const status = String(req.query.status || 'pending');
    const rows = db.prepare(`
      SELECT ot.id, ot.employee_id, ot.date, ot.duration, ot.type, ot.reason, ot.status, ot.created_at,
             e.name AS employee_name, e.department AS employee_department, e.position AS employee_position
      FROM overtime_requests ot
      JOIN employees e ON e.id = ot.employee_id
      WHERE ot.status = ?
      ORDER BY ot.created_at ASC
    `).all(status);
    const enriched = rows.map((row) => ({
      ...row,
      is_holiday_overtime: isHolidayOvertimeDate(row.date),
      holiday_label: isHolidayOvertimeDate(row.date) ? getHolidayDisplayLabel(row.date) : null,
    }));
    res.json(enriched);
  } catch (error) {
    console.error('Error fetching admin overtime:', error);
    res.status(500).json({ error: '获取加班申请列表失败' });
  }
});

app.post('/api/admin/overtime/:id/handle', authenticateToken, requireAdmin, (req, res, next) => {
  const tx = db.transaction((overtimeId, action) => {
    const operator = resolveOperator(req);
    return handleOvertimeRequest(overtimeId, action, operator);
  });

  try {
    const overtimeId = Number(req.params.id || req.body?.id);
    const action = normalizeAuditAction(req.body?.action ?? req.query?.action);
    if (!overtimeId || !action) {
      return sendMpSafeError(res, 400, '缺少加班申请 ID 或 action（approved/rejected）');
    }
    const result = tx(overtimeId, action);
    return res.json(result);
  } catch (error) {
    next(error);
  }
});

app.post('/api/employee/appeals', authenticateToken, (req, res, next) => {
  const tx = db.transaction((employeeId, attendanceId, date, reason) =>
    createAttendanceAppeal(employeeId, date, reason, attendanceId),
  );

  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser || authUser.role !== 'employee') {
      return sendMpSafeError(res, 403, '仅员工可提交考勤申诉');
    }

    const dateRaw = req.body?.date ?? req.query?.date;
    const date = dayjs(dateRaw).isValid()
      ? dayjs(dateRaw).format('YYYY-MM-DD')
      : String(dateRaw || '').trim();
    const reason = String(req.body?.reason ?? req.query?.reason ?? '').trim();
    const attendanceId = req.body?.attendance_id || req.query?.attendance_id
      ? Number(req.body?.attendance_id || req.query?.attendance_id)
      : null;

    const result = tx(authUser.id, attendanceId, date, reason);
    return res.json(result);
  } catch (error) {
    next(error);
  }
});

app.get('/api/employee/appeals', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });

    const appeals = db.prepare(`
      SELECT id, attendance_id, date, reason, original_status, status, created_at
      FROM attendance_appeals
      WHERE employee_id = ?
      ORDER BY created_at DESC
      LIMIT 30
    `).all(authUser.id);

    const pendingDates = appeals
      .filter((row) => row.status === 'pending')
      .map((row) => row.date);
    const approvedDates = appeals
      .filter((row) => row.status === 'approved')
      .map((row) => row.date);

    res.json({ appeals, pendingDates, approvedDates });
  } catch (error) {
    console.error('Error fetching employee appeals:', error);
    res.status(500).json({ error: '获取申诉记录失败' });
  }
});

app.get('/api/admin/appeals', authenticateToken, requireAdmin, (req, res) => {
  try {
    const status = String(req.query.status || 'pending');
    const rows = db.prepare(`
      SELECT aa.id, aa.employee_id, aa.attendance_id, aa.date, aa.reason, aa.original_status, aa.status, aa.created_at,
             e.name AS employee_name, e.department AS employee_department, e.position AS employee_position
      FROM attendance_appeals aa
      JOIN employees e ON e.id = aa.employee_id
      WHERE aa.status = ?
      ORDER BY aa.created_at ASC
    `).all(status);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching admin appeals:', error);
    res.status(500).json({ error: '获取申诉列表失败' });
  }
});

app.post('/api/admin/appeals/:id/handle', authenticateToken, requireAdmin, (req, res, next) => {
  const tx = db.transaction((appealId, action) => {
    const operator = resolveOperator(req);
    return handleAttendanceAppeal(appealId, action, operator);
  });

  try {
    const appealId = Number(req.params.id || req.body?.id);
    const action = normalizeAuditAction(req.body?.action ?? req.query?.action);
    if (!appealId || !action) {
      return sendMpSafeError(res, 400, '缺少申诉 ID 或 action（approved/rejected）');
    }
    const result = tx(appealId, action);
    return res.json(result);
  } catch (error) {
    next(error);
  }
});

// ========== 行政提效：公告中心 ==========
app.get('/api/admin/notices', authenticateToken, requireAdmin, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT n.*, (
        SELECT COUNT(*) FROM notice_reads nr WHERE nr.notice_id = n.id
      ) AS read_count
      FROM notices n
      ORDER BY n.effective_date DESC, n.id DESC
    `).all();
    res.json(rows);
  } catch (error) {
    console.error('Error fetching notices:', error);
    res.status(500).json({ error: '获取公告列表失败' });
  }
});

app.post('/api/admin/notices', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { title, content, effective_date } = req.body;
    if (!title || !content || !effective_date) {
      return res.status(400).json({ error: '缺少标题、内容或生效日期' });
    }
    const operator = resolveOperator(req);
    const result = db.prepare(`
      INSERT INTO notices (title, content, effective_date, created_by, is_active)
      VALUES (?, ?, ?, ?, 1)
    `).run(title, content, effective_date, operator);

    writeAuditLog(operator, 'publish_notice', null, {
      id: result.lastInsertRowid,
      title,
      effective_date,
    });

    res.json({ success: true, id: result.lastInsertRowid, message: '公告发布成功' });
  } catch (error) {
    console.error('Error publishing notice:', error);
    res.status(500).json({ error: '发布公告失败' });
  }
});

app.get('/api/notices/active', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });

    const today = dayjs().format('YYYY-MM-DD');
    const rows = db.prepare(`
      SELECT n.id, n.title, n.content, n.effective_date, n.created_at,
        CASE WHEN nr.employee_id IS NOT NULL THEN 1 ELSE 0 END AS is_read
      FROM notices n
      LEFT JOIN notice_reads nr ON nr.notice_id = n.id AND nr.employee_id = ?
      WHERE n.is_active = 1 AND DATE(n.effective_date) <= DATE(?)
      ORDER BY n.effective_date DESC, n.id DESC
    `).all(authUser.id, today);

    const unread = rows.filter((row) => !row.is_read);
    res.json({ notices: rows, unread });
  } catch (error) {
    console.error('Error fetching active notices:', error);
    res.status(500).json({ error: '获取公告失败' });
  }
});

app.post('/api/notices/:id/read', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });

    const noticeId = Number(req.params.id);
    db.prepare(`
      INSERT INTO notice_reads (notice_id, employee_id, read_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(notice_id, employee_id) DO NOTHING
    `).run(noticeId, authUser.id);

    res.json({ success: true, message: '已标记为已读' });
  } catch (error) {
    console.error('Error marking notice read:', error);
    res.status(500).json({ error: '标记已读失败' });
  }
});

// ========== 次日漏卡智能催办 ==========
const auditAndNotifyLeakCard = (employeeId) => {
  const yesterday = dayjs().subtract(1, 'day').format('YYYY-MM-DD');
  if (!checkIsWorkDay(yesterday)) return null;

  const record = db
    .prepare('SELECT * FROM attendance WHERE employee_id = ? AND DATE(date) = DATE(?)')
    .get(employeeId, yesterday);
  if (!record?.clock_in || record.clock_out) return null;

  const pendingCorrection = db
    .prepare(
      `SELECT id FROM correction_requests
       WHERE employee_id = ? AND DATE(correction_date) = DATE(?)
         AND status IN ('pending', 'approved')
       LIMIT 1`,
    )
    .get(employeeId, yesterday);
  if (pendingCorrection) return null;

  const existingPrompt = db
    .prepare(
      `SELECT id, title, content, type, is_read, created_at
       FROM employee_messages
       WHERE employee_id = ? AND type = 'leak_card_prompt' AND content LIKE ?
       ORDER BY id DESC LIMIT 1`,
    )
    .get(employeeId, `%${yesterday}%`);

  const schedule = getEmployeeWorkSchedule(employeeId);
  const leakDateLabel = dayjs(yesterday).format('M月D日');

  if (existingPrompt) {
    return {
      messageId: existingPrompt.id,
      date: yesterday,
      dateLabel: leakDateLabel,
      suggestedCorrectionTime: schedule.workEndTime,
      title: existingPrompt.title,
      content: existingPrompt.content,
      isRead: !!existingPrompt.is_read,
      alreadyExists: true,
    };
  }

  const title = '昨日下班漏卡提醒';
  const content = `检测到您昨天（${leakDateLabel}）缺漏了下班打卡，考勤处于异常状态，是否立即发起补卡？`;
  const result = db
    .prepare(
      `INSERT INTO employee_messages (employee_id, title, content, type, is_read)
       VALUES (?, ?, ?, 'leak_card_prompt', 0)`,
    )
    .run(employeeId, title, content);

  return {
    messageId: result.lastInsertRowid,
    date: yesterday,
    dateLabel: leakDateLabel,
    suggestedCorrectionTime: schedule.workEndTime,
    title,
    content,
    isRead: false,
    alreadyExists: false,
  };
};

app.get('/api/employee/init', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });

    const leakCard = auditAndNotifyLeakCard(authUser.id);
    const messages = db
      .prepare(
        `SELECT id, title, content, type, is_read, created_at
         FROM employee_messages WHERE employee_id = ?
         ORDER BY is_read ASC, created_at DESC LIMIT 50`,
      )
      .all(authUser.id);
    const unreadCount = messages.filter((m) => !m.is_read).length;

    res.json({
      success: true,
      leakCard,
      messages,
      unreadCount,
    });
  } catch (error) {
    console.error('Error in employee init:', error);
    res.status(500).json({ error: '初始化失败' });
  }
});

// ========== 行政提效：员工消息 / 催办 ==========
const mapEmployeeMessageRow = (row) => ({
  id: row.id,
  title: row.title,
  content: row.content,
  type: row.type || 'system',
  isRead: row.is_read ? 1 : 0,
  createTime: row.created_at,
  created_at: row.created_at,
  is_read: row.is_read,
});

const fetchEmployeeMessagesForUser = (employeeId) => {
  const rows = db.prepare(`
    SELECT id, title, content, type, is_read, created_at
    FROM employee_messages
    WHERE employee_id = ?
    ORDER BY is_read ASC, created_at DESC
    LIMIT 50
  `).all(employeeId);
  const messages = rows.map(mapEmployeeMessageRow);
  const unreadCount = messages.filter((item) => item.isRead === 0).length;
  return { messages, unreadCount };
};

const resolveMessageEmployeeId = (req) => {
  const authUser = req.user || resolveAuthUser(req);
  if (!authUser) return { error: '未授权', status: 401 };
  const requestedId = Number(req.query?.employeeId || req.body?.employeeId || authUser.id);
  if (!requestedId) return { error: '缺少 employeeId', status: 400 };
  if (authUser.role !== 'admin' && requestedId !== Number(authUser.id)) {
    return { error: '无权查看他人消息', status: 403 };
  }
  return { employeeId: requestedId };
};

app.get('/api/messages', authenticateToken, (req, res) => {
  try {
    const resolved = resolveMessageEmployeeId(req);
    if (resolved.error) {
      return sendMpSafeError(res, resolved.status || 400, resolved.error);
    }
    const payload = fetchEmployeeMessagesForUser(resolved.employeeId);
    return res.json({ success: true, ...payload });
  } catch (error) {
    console.error('Error fetching messages:', error);
    return sendMpSafeError(res, 500, '获取消息失败');
  }
});

app.post('/api/messages/:id/read', authenticateToken, (req, res) => {
  try {
    const resolved = resolveMessageEmployeeId(req);
    if (resolved.error) {
      return sendMpSafeError(res, resolved.status || 400, resolved.error);
    }
    const messageId = Number(req.params.id);
    if (!messageId) {
      return sendMpSafeError(res, 400, '缺少消息 ID');
    }
    db.prepare(`
      UPDATE employee_messages SET is_read = 1
      WHERE id = ? AND employee_id = ?
    `).run(messageId, resolved.employeeId);
    return res.json({ success: true, message: '已标记为已读', isRead: 1 });
  } catch (error) {
    console.error('Error marking message read:', error);
    return sendMpSafeError(res, 500, '标记消息已读失败');
  }
});

app.get('/api/employee/messages', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });

    const payload = fetchEmployeeMessagesForUser(authUser.id);
    res.json(payload);
  } catch (error) {
    console.error('Error fetching messages:', error);
    res.status(500).json({ error: '获取消息失败' });
  }
});

app.post('/api/employee/messages/:id/read', authenticateToken, (req, res) => {
  try {
    const authUser = req.user || resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: '未授权' });

    db.prepare(`
      UPDATE employee_messages SET is_read = 1
      WHERE id = ? AND employee_id = ?
    `).run(Number(req.params.id), authUser.id);

    res.json({ success: true });
  } catch (error) {
    console.error('Error marking message read:', error);
    res.status(500).json({ error: '标记消息已读失败' });
  }
});

app.post('/api/reminders', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { employee_id, title, content, status } = req.body;
    if (!employee_id) return res.status(400).json({ error: '缺少员工ID' });

    const employee = db.prepare('SELECT id, name, role FROM employees WHERE id = ?').get(employee_id);
    if (!employee) return res.status(404).json({ error: '员工不存在' });
    if (
      !employee ||
      employee.role !== 'employee' ||
      String(employee.name || '').trim().toLowerCase() === 'admin'
    ) {
      return res.status(400).json({ success: false, message: '仅可向普通员工发送催办通知' });
    }

    const msgTitle = title || '考勤异常催办提醒';
    const msgContent = content || `您好 ${employee.name}，管理员提醒您尽快处理今日考勤异常（${status || '未打卡/迟到'}），如有疑问请联系人事。`;

    const result = db.prepare(`
      INSERT INTO employee_messages (employee_id, title, content, type, is_read)
      VALUES (?, ?, ?, 'reminder', 0)
    `).run(employee_id, msgTitle, msgContent);

    const operator = resolveOperator(req);
    writeAuditLog(operator, 'send_reminder', null, {
      messageId: result.lastInsertRowid,
      employee_id,
      employee_name: employee.name,
    });

    res.json({ success: true, message: '催办通知已发送', id: result.lastInsertRowid });
  } catch (error) {
    console.error('Error sending reminder:', error);
    res.status(500).json({ error: '发送催办失败' });
  }
});

// ========== 行政提效：月度考勤汇总 Excel 导出 ==========
const sendMonthlyAttendanceReport = async (req, res) => {
  try {
    const month = resolveReportMonth(req.query);
    const department = String(req.query.department || '').trim();

    if (!isValidReportMonth(month)) {
      return res.status(400).json({ success: false, message: '月份格式应为 YYYY-MM' });
    }

    const buffer = await buildMonthlySettlementExcel(month, department);
    const fileName = formatMonthlyReportFilename(month, department);

    writeAuditLog(resolveOperator(req), 'export_monthly_attendance_report', null, {
      month,
      department,
      fileName,
      query: req.query,
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    return res.send(buffer);
  } catch (error) {
    console.error('[Excel Export Error]:', error);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: error?.message || '导出考勤汇总报表失败',
      });
    }
  }
};

app.get('/api/admin/reports/export', authenticateToken, requireAdmin, sendMonthlyAttendanceReport);

app.get('/api/attendance/monthly-settlement-export', authenticateToken, requireAdmin, sendMonthlyAttendanceReport);

// 全局异常兜底（须放在所有路由之后；4xx 统一 200 返回 JSON，避免小程序清空响应体）
app.use((err, req, res, next) => {
  console.error('全局异常兜底:', err);
  const statusCode = err.statusCode || err.status || 500;
  return sendMpSafeError(res, statusCode, err.message || '服务器内部错误');
});

// 启动服务器：本地 3001 端口
const server = app.listen(PORT, () => {
  console.log(`🚀 后端本地服务已启动：http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[fatal] 端口 ${PORT} 已被占用，请结束占用进程后重试`);
  } else {
    console.error('[fatal] 服务启动失败:', err.message);
  }
  process.exit(1);
});

bootstrapHolidayCalendars(db).catch((error) => {
  console.error('[holiday] 历法初始化失败:', error.message);
});
