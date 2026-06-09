import React, { useState, useEffect } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { Pie as StatusPie } from '@ant-design/plots';
import { Empty } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient } from '@/utils/apiClient';
import { unwrapAttendanceResponse } from '@/utils/attendanceApi';
import DepartmentAttendanceBoard from '@/components/DepartmentAttendanceBoard';
import { Card, Row, Col, Typography, Tag, Button, message, DatePicker, Space, Spin, Avatar } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { UserOutlined, TeamOutlined, ClockCircleOutlined, AlertOutlined, BellOutlined } from '@ant-design/icons';
const { Title, Text } = Typography;

interface Employee {
  id: number;
  name: string;
  position: string;
  department: string;
  hire_date: string;
  avatar_path?: string;
}

const DEPT_COLORS: Record<string, string> = {
  '研发部': '#0d9488', '技术部': '#0d9488',
  '设计部': '#8b5cf6',
  '市场部': '#f59e0b',
  '销售部': '#3b82f6',
};

const CHART_COLORS = ['#0d9488', '#14b8a6', '#5eead4', '#99f6e4', '#f59e0b', '#8b5cf6', '#3b82f6', '#ef4444'];

const STAT_CARD_STYLE: React.CSSProperties = {
  borderRadius: 8,
  border: '1px solid var(--color-border, #e2e8f0)',
  boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.04))',
  cursor: 'pointer',
  transition: 'box-shadow 0.2s, transform 0.2s',
};

const Dashboard: React.FC = () => {
  const [departmentData, setDepartmentData] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, topDept: { name: '核心部门', count: 0 }, newCount: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const [chartDebug, setChartDebug] = useState<any[]>([]);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const [attendanceData, setAttendanceData] = useState({
    attendanceRate: 0,
    abnormalEmployees: [] as any[],
    isWorkDay: true,
    holidayLabel: null as string | null,
    expectedAttendance: 0,
  });
  const [statusDistributionData, setStatusDistributionData] = useState<{ type: string; value: number }[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [remindingId, setRemindingId] = useState<number | null>(null);
  const [exportMonth, setExportMonth] = useState<Dayjs>(() => dayjs());
  const [exportLoading, setExportLoading] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const fetchStatistics = async () => {
    setStatsLoading(true);
    try {
      const data = await apiClient.get<any>('/api/stats');
      if (data) {
        setDepartmentData(data.departmentDistribution);
        setStats({ total: data.total, topDept: data.topDept || { name: '核心部门', count: 0 }, newCount: 0 });
      }
    } catch (error) { console.error('Error fetching statistics:', error); }
    finally { setStatsLoading(false); }
  };

  const isAttendanceEmployee = (item: { name?: string; role?: string }) => {
    const name = (item.name || '').trim().toLowerCase();
    return item.role !== 'admin' && name !== 'admin';
  };

  const fetchAttendanceData = async () => {
    setAttendanceLoading(true);
    try {
      const raw = await apiClient.get<unknown>('/api/attendance');
      if (!raw) return;
      const { records, meta } = unwrapAttendanceResponse(raw);
      const data = records.filter(isAttendanceEmployee);

      if (!meta.isWorkDay) {
        setStatusDistributionData([{ type: '今日放假', value: 1 }]);
        setAttendanceData({ attendanceRate: 0, abnormalEmployees: [], isWorkDay: false, holidayLabel: meta.holidayLabel || '今日放假', expectedAttendance: 0 });
        return;
      }

      const totalEmployees = meta.expectedAttendance || data.length;
      const attendedEmployees = data.filter((item: any) => item.status !== '未打卡' && item.status !== '放假').length;
      const rate = totalEmployees > 0 ? (attendedEmployees / totalEmployees) * 100 : 0;
      const abnormalEmployees = data.filter((item: any) => item.status === '未打卡' || item.status === '迟到');

      const counter: Record<string, number> = { 正常: 0, 迟到: 0, 早退: 0, 异常早退: 0, 已审批早退: 0, 未打卡: 0, 请假: 0, 放假: 0 };
      data.forEach((item: any) => {
        const s = item.status || '未打卡';
        counter[s] = (counter[s] || 0) + 1;
      });
      const cd = Object.entries(counter).filter(([, v]) => v > 0).map(([type, value]) => ({ type, value }));

      setChartDebug(cd);
      setStatusDistributionData(cd);
      setAttendanceData({ attendanceRate: parseFloat(rate.toFixed(2)), abnormalEmployees, isWorkDay: true, holidayLabel: null, expectedAttendance: totalEmployees });
    } catch (error) { console.error('Error fetching attendance data:', error); }
    finally { setAttendanceLoading(false); }
  };

  const statusPieConfig = {
    data: statusDistributionData,
    angleField: 'value',
    colorField: 'type',
    radius: 0.9,
    label: { text: 'type', style: { fontSize: 12 } },
    legend: { color: { title: false, position: 'bottom' as const, rowPadding: 4 } },
    color: ({ type }: { type: string }) => {
      if (type === '正常' || type === '已审批早退' || type === '放假' || type === '今日放假') return '#10b981';
      if (type === '迟到' || type === '早退' || type === '异常早退') return '#ef4444';
      if (type === '未打卡') return '#94a3b8';
      if (type === '请假') return '#3b82f6';
      return '#cbd5e1';
    },
  };

  useEffect(() => {
    if (location.pathname === '/dashboard') { fetchStatistics(); fetchAttendanceData(); }
  }, [location.pathname]);

  const getDepartmentColor = (department: string) => DEPT_COLORS[department] || '#64748b';

  const handleRemind = async (item: { employee_id: number; name: string; status: string }) => {
    setRemindingId(item.employee_id);
    try {
      await apiClient.post('/api/reminders', { employee_id: item.employee_id, status: item.status, content: `您好 ${item.name}，您今日考勤状态为「${item.status}」，请尽快处理或申请补卡。` });
      message.success(`已向 ${item.name} 发送催办通知`);
    } catch (error: any) { message.error(error.message || '催办发送失败'); }
    finally { setRemindingId(null); }
  };

  const handleExportExcel = async () => {
    setExportLoading(true);
    try {
      const month = exportMonth.format('YYYY-MM');
      const [y, m] = month.split('-');
      const blob = await apiClient.getBlob(`/api/admin/reports/export?month=${month}&year=${y}&monthNum=${Number(m)}`);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${y}年${m}月考勤表.xlsx`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      setSuccessMessage('考勤汇总报表导出成功');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      setErrorMessage('导出失败，请重试');
      setTimeout(() => setErrorMessage(''), 3000);
    } finally { setExportLoading(false); }
  };

  /* ====== Stat card helper ====== */
  const statCard = (
    title: string,
    value: number | string,
    prefix: React.ReactNode,
    color: string,
    loading: boolean,
    navigateTo: string,
    suffix?: string,
  ) => (
    <Card
      hoverable
      loading={loading}
      style={STAT_CARD_STYLE}
      styles={{ body: { padding: '20px 24px' } }}
      onClick={() => navigate(navigateTo)}
      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-lg)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-sm)'; e.currentTarget.style.transform = 'translateY(0)'; }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>{title}</Text>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span style={{ fontSize: 32, fontWeight: 700, color, fontFamily: 'DM Sans, PingFang SC, sans-serif', lineHeight: 1.1 }}>
              {typeof value === 'number' ? value.toLocaleString() : value}
            </span>
            {suffix && <span style={{ fontSize: 16, color, fontWeight: 500 }}>{suffix}</span>}
          </div>
        </div>
        <div style={{
          width: 44, height: 44, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: `${color}12`, color, fontSize: 20,
        }}>
          {prefix}
        </div>
      </div>
    </Card>
  );

  return (
    <div className="dashboard">
      {errorMessage && <div className="toast error">{errorMessage}</div>}
      {successMessage && <div className="toast success">{successMessage}</div>}

      <Title level={4} style={{ marginBottom: 24 }}>仪表盘</Title>

      <DepartmentAttendanceBoard compact />

      {/* ====== Stats Row ====== */}
      <Row gutter={[20, 20]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={8}>
          {statCard('员工总数', stats.total, <UserOutlined />, '#0d9488', statsLoading, '/employees')}
        </Col>
        <Col xs={24} sm={8}>
          {statCard('全部人员', stats.total, <TeamOutlined />, '#8b5cf6', statsLoading, '/employees')}
        </Col>
        <Col xs={24} sm={8}>
          {statCard(
            attendanceData.isWorkDay ? '今日到岗率' : '今日出勤',
            attendanceData.isWorkDay ? attendanceData.attendanceRate : attendanceData.holidayLabel || '今日放假',
            <ClockCircleOutlined />,
            attendanceData.isWorkDay ? (attendanceData.attendanceRate >= 90 ? '#10b981' : '#f59e0b') : '#10b981',
            attendanceLoading,
            '/attendance',
            attendanceData.isWorkDay ? '%' : undefined,
          )}
        </Col>
      </Row>

      {/* ====== Charts Row ====== */}
      <Row gutter={[20, 20]}>
        <Col xs={24} md={12}>
          <Card title="部门人数占比" style={{ borderRadius: 8 }}>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={departmentData} cx="50%" cy="50%" labelLine={false} outerRadius={100} fill="#8884d8" dataKey="value"
                  label={({ name, percent }) => `${name}: ${((percent ?? 0) * 100).toFixed(0)}%`}>
                  {(departmentData || []).map((_, index) => (
                    <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card title="最近入职" style={{ borderRadius: 8 }}>
            {(stats as any).recentEmployees?.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {((stats as any).recentEmployees || []).map((emp: Employee) => (
                  <div key={emp.id} style={{
                    display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px',
                    borderRadius: 8, border: '1px solid var(--color-border-light, #f1f5f9)',
                    borderLeft: `3px solid ${getDepartmentColor(emp.department)}`, background: '#fafbfc',
                  }}>
                    <Avatar size={44} style={{ backgroundColor: getDepartmentColor(emp.department), flexShrink: 0 }}>
                      {emp.name.charAt(0)}
                    </Avatar>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--color-text)' }}>{emp.name}</div>
                      <Text type="secondary" style={{ fontSize: 13 }}>{emp.position}</Text>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <Tag color={getDepartmentColor(emp.department)}>{emp.department}</Tag>
                      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 4 }}>{emp.hire_date}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty description="暂无最近入职员工" />
            )}
          </Card>
        </Col>
      </Row>

      {/* ====== Status Distribution ====== */}
      <Row gutter={[20, 20]} style={{ marginTop: 24 }}>
        <Col xs={24}>
          <Card title="今日考勤状态分布" style={{ borderRadius: 8 }}>
            <div style={{ minHeight: 300, width: '100%' }}>
              {statusDistributionData.length > 0 ? (
                <StatusPie {...statusPieConfig} />
              ) : (
                <Empty description={attendanceData.isWorkDay ? '今日无考勤数据' : '今日放假'} />
              )}
            </div>
          </Card>
        </Col>
      </Row>

      {/* ====== Anomaly List ====== */}
      <Row gutter={[20, 20]} style={{ marginTop: 24 }}>
        <Col xs={24}>
          <Card
            title={<Space><AlertOutlined style={{ color: '#f59e0b' }} />异常预警列表</Space>}
            style={{ borderRadius: 8 }}
          >
            {attendanceLoading ? (
              <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
            ) : attendanceData.abnormalEmployees.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {attendanceData.abnormalEmployees.map((item) => (
                  <div key={item.employee_id} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '14px 16px', borderRadius: 8,
                    border: '1px solid var(--color-border-light, #f1f5f9)',
                    background: '#fafbfc',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <Avatar style={{ backgroundColor: item.status === '未打卡' ? '#94a3b8' : '#ef4444', flexShrink: 0 }} size={40}>
                        {item.name?.charAt(0)}
                      </Avatar>
                      <div>
                        <div style={{ fontWeight: 600, marginBottom: 2 }}>{item.name}</div>
                        <Space size={6} wrap>
                          <Text type="secondary" style={{ fontSize: 13 }}>{item.employee_department}</Text>
                          <Text type="secondary" style={{ fontSize: 13 }}>{item.position}</Text>
                          <Tag color={item.status === '未打卡' ? 'default' : 'error'}>{item.status}</Tag>
                          {item.clock_in && <Text type="secondary" style={{ fontSize: 13 }}>打卡：{item.clock_in}</Text>}
                        </Space>
                      </div>
                    </div>
                    <Space size={8} style={{ flexShrink: 0 }}>
                      <Button type="primary" size="small" icon={<BellOutlined />}
                        loading={remindingId === item.employee_id}
                        onClick={() => handleRemind(item)}>催办</Button>
                      <Button size="small" onClick={() => navigate(`/attendance?department=${item.employee_department || ''}`)}>去补卡</Button>
                    </Space>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-success, #10b981)', fontSize: 15 }}>
                {attendanceData.isWorkDay ? '今日无异常考勤' : `${attendanceData.holidayLabel || '今日放假'}，不计入应出勤与异常预警`}
              </div>
            )}
          </Card>
        </Col>
      </Row>

      {/* ====== Export ====== */}
      <Card title="Excel 报表导出" style={{ marginTop: 24, borderRadius: 8 }}>
        <Space wrap>
          <DatePicker picker="month" value={exportMonth} onChange={(date) => date && setExportMonth(date)} allowClear={false} />
          <Button type="primary" loading={exportLoading} onClick={handleExportExcel}>导出考勤汇总 Excel</Button>
        </Space>
      </Card>
    </div>
  );
};

export default Dashboard;
