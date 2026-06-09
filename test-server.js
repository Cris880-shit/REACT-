const express = require('express');
const Database = require('better-sqlite3');
const cors = require('cors');

const app = express();
const port = 3001;

// 启用 CORS
app.use(cors());
app.use(express.json());

// 初始化数据库
const db = new Database('./company.db');

// 测试接口
app.get('/test', (req, res) => {
  res.json({ message: 'Server is running' });
});

// 启动服务器
app.listen(port, () => {
  console.log(`Test server running at http://localhost:${port}`);
});
