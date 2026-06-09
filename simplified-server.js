const express = require('express');
const Database = require('better-sqlite3');
const cors = require('cors');
const dayjs = require('dayjs');

const app = express();
const port = 3001;

// 启用 CORS
app.use(cors());
app.use(express.json());

// 初始化数据库
const db = new Database('./company.db');

// 确保 attendance 表存在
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

// 确保 status 字段存在
try {
  db.exec("ALTER TABLE attendance ADD COLUMN IF NOT EXISTS status TEXT DEFAULT '未打卡'");
  console.log('确保 status 字段存在');
} catch (error) {
  console.log('status 字段已存在');
}

// 重置接口
app.post('/api/attendance/reset', (req, res) => {
  try {
    console.log('重置请求体:', req.body);
    const { employee_id, date } = req.body;
    
    if (!employee_id || !date) {
      console.log('缺失必要参数:', { employee_id, date });
      return res.status(400).json({ error: '缺失必要参数' });
    }
    
    console.log('执行重置，参数为:', employee_id, date);
    
    const sql = "UPDATE attendance SET clock_in = NULL, clock_out = NULL, status = '未打卡' WHERE employee_id = ? AND date = ?";
    const resetAttendance = db.prepare(sql);
    
    try {
      console.log('执行SQL:', sql);
      console.log('参数:', [employee_id, date]);
      const result = resetAttendance.run(employee_id, date);
      console.log('重置结果:', result);
      
      if (result.changes === 0) {
        console.log('没有找到记录，创建新记录');
        const insertAttendance = db.prepare('INSERT INTO attendance (employee_id, date, status) VALUES (?, ?, ?)');
        const insertResult = insertAttendance.run(employee_id, date, '未打卡');
        console.log('创建新记录结果:', insertResult);
      }
      
      res.json({ success: true, message: '考勤记录重置成功' });
    } catch (sqlError) {
      console.error('SQL执行错误:', sqlError.message);
      res.status(500).json({ error: sqlError.message });
    }
  } catch (error) {
    console.error('重置失败详情:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// 启动服务器
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
