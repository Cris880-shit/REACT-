import React, { useState, useEffect } from 'react';
import { apiClient } from '@/utils/apiClient';
import { unwrapAttendanceResponse } from '@/utils/attendanceApi';
import DepartmentAttendanceBoard from '@/components/DepartmentAttendanceBoard';
import { Card, Table, Button, Space, Typography, Modal, DatePicker, TimePicker, message, Tag, Select, Spin, Divider } from 'antd';
import { ClockCircleOutlined, EditTwoTone, CheckCircleOutlined, DownloadOutlined, FileExcelOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
const { Title } = Typography;
const { Option } = Select;

const AttendanceManagement: React.FC = () => {
  const [attendanceList, setAttendanceList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('');
  const [departments, setDepartments] = useState<string[]>([]);
  const [isWeeklyView, setIsWeeklyView] = useState(false);

  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
  const [correctionTime, setCorrectionTime] = useState<string>('');
  const [correctionDate, setCorrectionDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [correctionType, setCorrectionType] = useState<'in' | 'out'>('in');
  const [settlementMonth, setSettlementMonth] = useState(dayjs());
  const [settlementExporting, setSettlementExporting] = useState(false);
  const [batchLoading, setBatchLoading] = useState<string | null>(null);
  const [chartRefreshKey, setChartRefreshKey] = useState(0);

  const fetchWithAuth = async (path: string, options: RequestInit = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    try {
      if (method === 'GET') return await apiClient.get<any>(path, options);
      if (method === 'POST') return await apiClient.post<any>(path, options.body, options);
      return await apiClient.delete<any>(path, options);
    } catch (error) {
      console.error('API request error:', error);
      message.error('请求失败，请检查网络连接');
      return null;
    }
  };

  // 获取部门列表
  useEffect(() => {
    const fetchDepartments = async () => {
      const data = await fetchWithAuth('/api/departments');
      if (data) {
        setDepartments(data.map((dept: any) => dept.name));
      }
    };

    fetchDepartments();
  }, []);

  // 获取考勤列表
  const fetchAttendanceList = async () => {
    setLoading(true);
    try {
      if (isWeeklyView) {
        const dateList = Array.from({ length: 7 }, (_, i) =>
          dayjs(selectedDate).subtract(6 - i, 'day').format('YYYY-MM-DD')
        );
        const requestList = dateList.map((date) => {
          let path = `/api/attendance?date=${date}`;
          if (selectedDepartment) {
            path += `&department=${selectedDepartment}`;
          }
          return fetchWithAuth(path);
        });
        const results = await Promise.all(requestList);
        const merged = results
          .map((item) => unwrapAttendanceResponse(item).records)
          .flat()
          .map((row: any) => ({
            ...row,
            date: row.date || selectedDate,
          }));
        setAttendanceList(merged);
      } else {
        let path = `/api/attendance?date=${selectedDate}`;
        if (selectedDepartment) {
          path += `&department=${selectedDepartment}`;
        }
        const data = await fetchWithAuth(path);
        if (data) {
          setAttendanceList(unwrapAttendanceResponse(data).records);
        }
      }
    } catch (error) {
      console.error('Error fetching attendance list:', error);
      message.error('获取考勤列表失败');
    } finally {
      setLoading(false);
    }
  };

  const refreshAttendanceViews = async () => {
    await fetchAttendanceList();
    setChartRefreshKey((key) => key + 1);
  };

  // 初始加载和日期/部门变化时获取考勤列表
  useEffect(() => {
    console.log('当前请求参数:', { selectedDate, selectedDepartment });
    fetchAttendanceList();
  }, [selectedDate, selectedDepartment, isWeeklyView]);

  // 处理打卡
  const handleClock = async (employeeId: number, type: 'in' | 'out') => {
    try {
      const data = await fetchWithAuth('/api/attendance/clock', {
        method: 'POST',
        body: JSON.stringify({ employee_id: employeeId }),
      });
      
      if (data) {
        message.success(data.message);
        await refreshAttendanceViews();
      }
    } catch (error: any) {
      message.error(error.message || '打卡失败');
    }
  };

  // 打开补卡/修正弹窗
  const handleOpenCorrectionModal = (employee: any, type: 'in' | 'out') => {
    setSelectedEmployee(employee);
    setCorrectionType(type);
    setCorrectionDate(selectedDate);
    // 设置默认时间为当前时间
    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const seconds = now.getSeconds().toString().padStart(2, '0');
    setCorrectionTime(`${hours}:${minutes}:${seconds}`);
    setShowCorrectionModal(true);
  };

  // 提交补卡/修正
  const handleSubmitCorrection = async () => {
    if (!selectedEmployee) return;
    
    try {
      const data = await fetchWithAuth('/api/attendance/update', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: selectedEmployee.employee_id,
          date: correctionDate,
          clock_type: correctionType,
          time: correctionTime
        })
      });
      
      if (data) {
        message.success(data.message);
        setShowCorrectionModal(false);
        await refreshAttendanceViews();
      }
    } catch (error: any) {
      message.error(error.message || '补卡失败');
    }
  };

  // 批量运维：一键打卡 / 迟到 / 重置
  const runBatchAction = async (action: 'checkIn' | 'late' | 'reset') => {
    const execute = async () => {
      setBatchLoading(action);
      try {
        const data = await apiClient.post<{ success?: boolean; message?: string; affectedCount?: number }>(
          '/api/attendance/batch-action',
          { action, date: selectedDate },
        );
        if (data) {
          message.success(data.message || '批量操作成功');
          await refreshAttendanceViews();
        }
      } catch (error: any) {
        message.error(error.message || '批量操作失败');
      } finally {
        setBatchLoading(null);
      }
    };

    if (action === 'reset') {
      Modal.confirm({
        title: '确认重置考勤记录？',
        content: `将清空 ${selectedDate} 的全部考勤打卡/异常记录，此操作不可撤销。`,
        okText: '确认重置',
        cancelText: '取消',
        okButtonProps: { danger: true },
        onOk: execute,
      });
      return;
    }

    await execute();
  };

  // 重置考勤记录
  const handleResetAttendance = async (employeeId: number) => {
    try {
      // 弹出确认框
      if (window.confirm('确定要重置该员工的考勤记录吗？')) {
        const payload = {
          employee_id: employeeId,
          date: selectedDate
        };
        console.log('准备重置的数据:', payload);
        
        const data = await fetchWithAuth('/api/attendance/reset', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        
        if (data) {
          message.success(data.message);
          await refreshAttendanceViews();
        }
      }
    } catch (error: any) {
      message.error(error.message || '重置失败');
    }
  };

  // 状态标签颜色
  const getStatusColor = (status: string) => {
    switch (status) {
      case '正常':
        return 'success';
      case '迟到':
      case '早退':
      case '异常早退':
        return 'error';
      case '已审批早退':
        return 'success';
      case '未打卡':
        return 'default';
      case '请假':
        return 'blue';
      default:
        return 'default';
    }
  };

  // 导出当前报表为 CSV
  const handleExportCurrentReport = () => {
    if (!attendanceList.length) {
      message.warning('当前没有可导出的数据');
      return;
    }

    const header = ['日期', '姓名', '部门', '上班时间', '下班时间', '状态'];
    const escapeCsv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = attendanceList.map((item: any) => [
      item.date || selectedDate,
      item.name || '',
      item.employee_department || '',
      item.clock_in || '未打卡',
      item.clock_out || '未打卡',
      item.status || '未打卡'
    ]);
    const csv = [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    const scope = isWeeklyView ? '近一周' : selectedDate;
    a.href = url;
    a.download = `考勤报表_${scope}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    message.success('报表导出成功');
  };

  const handleMonthlySettlementExport = async () => {
    setSettlementExporting(true);
    try {
      const month = settlementMonth.format('YYYY-MM');
      const [y, m] = month.split('-');
      let path = `/api/admin/reports/export?month=${month}&year=${y}&monthNum=${Number(m)}`;
      if (selectedDepartment) {
        path += `&department=${encodeURIComponent(selectedDepartment)}`;
      }
      const blob = await apiClient.getBlob(path);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = selectedDepartment
        ? `${y}年${m}月考勤表_${selectedDepartment}.xlsx`
        : `${y}年${m}月考勤表.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      message.success('月度结转表已生成');
    } catch (error: any) {
      message.error(error.message || '生成月度结转表失败');
    } finally {
      setSettlementExporting(false);
    }
  };

  // 表格列定义
  const columns = [
    {
      title: '日期',
      dataIndex: 'date',
      key: 'date',
      width: 110,
      render: (text: string) => text || selectedDate,
    },
    {
      title: '员工信息',
      key: 'employee_info',
      render: (_: any, record: any) => (
        <div>
          <div style={{ fontWeight: 600 }}>{record.name}</div>
          <div style={{ fontSize: 12, color: '#666' }}>
            {record.employee_department} / {record.position}
          </div>
        </div>
      ),
    },
    {
      title: '打卡时间',
      key: 'clock_time',
      render: (_: any, record: any) => (
        <div style={{ fontSize: 13, lineHeight: 1.7 }}>
          <div>上班：{record.clock_in || '未打卡'}</div>
          <div>下班：{record.clock_out || '未打卡'}</div>
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Tag color={getStatusColor(status)}>
          {status}
        </Tag>
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 360,
      render: (_: any, record: any) => (
        <Space size={[8, 8]} wrap>
          <Button 
            type="primary" 
            size="small" 
            onClick={() => handleClock(record.employee_id, 'in')}
          >
            上班打卡
          </Button>
          <Button 
            size="small" 
            onClick={() => handleClock(record.employee_id, 'out')}
          >
            下班打卡
          </Button>
          <Button 
            icon={<EditTwoTone />} 
            size="small" 
            onClick={() => handleOpenCorrectionModal(record, 'in')}
          >
            补上班卡
          </Button>
          <Button 
            icon={<EditTwoTone />} 
            size="small" 
            onClick={() => handleOpenCorrectionModal(record, 'out')}
          >
            补下班卡
          </Button>
          <Button 
            danger 
            size="small" 
            onClick={() => handleResetAttendance(record.employee_id)}
          >
            重置
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className="attendance-management">
      {!isWeeklyView && (
        <DepartmentAttendanceBoard date={selectedDate} refreshKey={chartRefreshKey} />
      )}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center' }}>
            <ClockCircleOutlined style={{ marginRight: 8 }} /> 考勤管理
          </h2>
          <Space style={{ flexWrap: 'wrap' }}>
            <DatePicker 
              value={selectedDate ? dayjs(selectedDate) : null}
              onChange={(date) => setSelectedDate(date ? date.format('YYYY-MM-DD') : '')}
              style={{ width: 150 }}
            />
            <Button
              type={isWeeklyView ? 'primary' : 'default'}
              onClick={() => setIsWeeklyView((prev) => !prev)}
            >
              {isWeeklyView ? '单日模式' : '近一周'}
            </Button>
            <Select
              placeholder="选择部门"
              value={selectedDepartment}
              onChange={setSelectedDepartment}
              style={{ width: 150 }}
            >
              <Option value="">所有部门</Option>
              {departments.map(dept => (
                <Option key={dept} value={dept}>{dept}</Option>
              ))}
            </Select>
            <Button
              type="primary"
              loading={batchLoading === 'checkIn'}
              onClick={() => runBatchAction('checkIn')}
              style={{
                backgroundColor: '#52c41a',
                borderColor: '#52c41a',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              一键打卡
            </Button>
            <Button
              danger
              loading={batchLoading === 'late'}
              onClick={() => runBatchAction('late')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              全员设置为迟到
            </Button>
            <Button
              loading={batchLoading === 'reset'}
              onClick={() => runBatchAction('reset')}
              style={{
                color: '#d97706',
                borderColor: '#f59e0b',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              一键重置考勤记录
            </Button>
            <Divider type="vertical" style={{ height: 28, margin: '0 4px' }} />
            <Button type="primary" onClick={() => void refreshAttendanceViews()} loading={loading}>
              <CheckCircleOutlined /> 刷新
            </Button>
            <Button onClick={handleExportCurrentReport} icon={<DownloadOutlined />}>
              导出当日 CSV
            </Button>
            <DatePicker
              picker="month"
              value={settlementMonth}
              onChange={(date) => date && setSettlementMonth(date)}
              style={{ width: 130 }}
            />
            <Button
              type="primary"
              icon={<FileExcelOutlined />}
              loading={settlementExporting}
              onClick={handleMonthlySettlementExport}
            >
              一键生成月度结转表
            </Button>
          </Space>
        </div>
        
        <Table 
          columns={columns} 
          dataSource={attendanceList} 
          rowKey={(record) => record.employee_id} 
          loading={loading}
          pagination={{ pageSize: 8 }}
        />
      </Card>
      
      {/* 补卡/修正弹窗 */}
      <Modal
        title={correctionType === 'in' ? '补上班卡' : '补下班卡'}
        open={showCorrectionModal}
        onOk={handleSubmitCorrection}
        onCancel={() => setShowCorrectionModal(false)}
        okText="确定"
        cancelText="取消"
      >
        {selectedEmployee && (
          <div>
            <p style={{ marginBottom: 16 }}>员工：{selectedEmployee.name}</p>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', marginBottom: 8, fontSize: '14px' }}>日期:</label>
              <DatePicker 
                value={dayjs(correctionDate)}
                onChange={(date) => setCorrectionDate(date ? date.format('YYYY-MM-DD') : '')}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: 8, fontSize: '14px' }}>时间:</label>
              <TimePicker 
                value={dayjs(correctionTime, 'HH:mm:ss')}
                onChange={(time, timeString) => {
                  // 强制转换为字符串，并处理数组情况
                  const finalTime = Array.isArray(timeString) ? timeString[0] : timeString;
                  setCorrectionTime(finalTime || '');
                }}
                format="HH:mm:ss"
                style={{ width: '100%' }}
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={settlementExporting}
        footer={null}
        closable={false}
        centered
        width={360}
      >
        <div style={{ textAlign: 'center', padding: '24px 8px' }}>
          <Spin size="large" />
          <p style={{ marginTop: 20, marginBottom: 0, fontSize: 15, color: '#0d9488' }}>
            正在计算并生成精美报表...
          </p>
          <p style={{ marginTop: 8, color: '#888', fontSize: 13 }}>
            整合应出勤、请假、扣款等数据，请稍候
          </p>
        </div>
      </Modal>
    </div>
  );
};

export default AttendanceManagement;