import React, { useState, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { apiClient } from '@/utils/apiClient';
import {
  Card, Table, Input, Button, Space, Typography, Modal, Form, Select, DatePicker,
  Upload, message, Tag, Avatar, Popconfirm, Empty,
} from 'antd';
import dayjs from 'dayjs';
import {
  SearchOutlined, PlusOutlined, EditOutlined, DeleteOutlined,
  ClockCircleOutlined, EditTwoTone, UserOutlined,
} from '@ant-design/icons';
const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

type EmployeeStatusCode = 'NORMAL' | 'ON_LEAVE' | 'PREGNANT';

interface Employee {
  id: number;
  name: string;
  position: string;
  department: string;
  hire_date: string;
  prior_work_years?: number;
  totalWorkYears?: number;
  annualLeaveTotal?: number;
  status?: EmployeeStatusCode;
  attendanceExempt?: boolean;
  avatar_path?: string;
  role?: string;
}

const EMPLOYEE_STATUS_OPTIONS: { label: string; value: EmployeeStatusCode }[] = [
  { label: '正常', value: 'NORMAL' },
  { label: '休假中', value: 'ON_LEAVE' },
  { label: '怀孕（产假中）', value: 'PREGNANT' },
];

const renderEmployeeStatusTag = (status?: EmployeeStatusCode) => {
  switch (status) {
    case 'ON_LEAVE': return <Tag color="processing">休假中</Tag>;
    case 'PREGNANT': return <Tag color="#eb2f96">怀孕(产假中)</Tag>;
    default: return <Tag color="success">正常</Tag>;
  }
};

const renderAnnualLeaveTag = (days?: number) => {
  const value = Number(days) || 0;
  if (value >= 15) return <Tag color="gold">{value}天</Tag>;
  if (value >= 10) return <Tag color="blue">{value}天</Tag>;
  if (value >= 5) return <Tag color="green">{value}天</Tag>;
  return <Tag>{value}天</Tag>;
};

const isManageableEmployee = (employee: Employee) => {
  const name = (employee.name || '').trim().toLowerCase();
  return employee.role !== 'admin' && name !== 'admin';
};

const EmployeeList: React.FC = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const location = useLocation();
  const [showModal, setShowModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [addForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [departments, setDepartments] = useState<string[]>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);

  const [currentTime, setCurrentTime] = useState(new Date());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [attendanceRecord, setAttendanceRecord] = useState<any>(null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);

  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [correctionType, setCorrectionType] = useState<'in' | 'out'>('in');
  const [correctionTime, setCorrectionTime] = useState<string>('');
  const [correctionDate, setCorrectionDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [correctionLoading, setCorrectionLoading] = useState(false);

  const clockableEmployees = useMemo(() => employees.filter(isManageableEmployee), [employees]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) setIsLoggedIn(true);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const dept = (params.get('department') || params.get('dept') || '').trim();
    setDepartmentFilter(dept);
  }, [location.search]);

  const buildEmployeesPath = () => {
    const params = new URLSearchParams();
    if (searchTerm) params.append('search', searchTerm);
    if (departmentFilter) params.append('department', departmentFilter);
    const qs = params.toString();
    return qs ? `/api/employees?${qs}` : '/api/employees';
  };

  const loadEmployees = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<Employee[]>(buildEmployeesPath());
      if (data) {
        const list = Array.isArray(data) ? data.filter(isManageableEmployee) : [];
        setEmployees(list);
        setSelectedEmployeeId((prev) => (prev && list.some((e) => e.id === prev) ? prev : null));
      }
    } catch (error) { console.error('Error fetching employees:', error); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadEmployees(); }, [searchTerm, departmentFilter]);

  useEffect(() => {
    const fetchDepartments = async () => {
      setDepartmentsLoading(true);
      try {
        const data = await apiClient.get<Array<{ name: string }>>('/api/departments');
        if (data) setDepartments(data.map((dept) => dept.name));
      } catch { /* ignore */ }
      finally { setDepartmentsLoading(false); }
    };
    fetchDepartments();
  }, []);

  useEffect(() => {
    if (!departmentFilter || departments.length === 0) return;
    if (!departments.includes(departmentFilter)) setDepartmentFilter('');
  }, [departmentFilter, departments]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchAttendanceRecord = async (employeeId: number) => {
    setAttendanceLoading(true);
    try {
      const data = await apiClient.get<{ record?: any }>(`/api/attendance/today?employee_id=${employeeId}`);
      setAttendanceRecord(data?.record ?? null);
    } catch { /* ignore */ }
    finally { setAttendanceLoading(false); }
  };

  const handleClock = async (employeeId: number) => {
    setAttendanceLoading(true);
    try {
      const data = await apiClient.post<{ message: string; record?: any }>('/api/attendance/clock', { employee_id: employeeId });
      message.success(data?.message || '打卡成功');
      if (data?.record) setAttendanceRecord(data.record);
    } catch (error: any) { message.error(error.message || '打卡失败'); }
    finally { setAttendanceLoading(false); }
  };

  const handleEmployeeSelect = (employeeId: number) => {
    if (!employeeId) { setSelectedEmployeeId(null); setAttendanceRecord(null); return; }
    setSelectedEmployeeId(employeeId);
    fetchAttendanceRecord(employeeId);
  };

  const openCorrectionModal = (type: 'in' | 'out') => {
    setCorrectionType(type);
    const now = new Date();
    setCorrectionDate(now.toISOString().split('T')[0]);
    setCorrectionTime(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`);
    setShowCorrectionModal(true);
  };

  const handleSubmitCorrection = async () => {
    if (!selectedEmployeeId) return;
    setCorrectionLoading(true);
    try {
      const data = await apiClient.post<{ message: string; record?: any }>('/api/attendance/update', {
        employee_id: selectedEmployeeId, date: correctionDate, clock_type: correctionType, time: correctionTime,
      });
      message.success(data?.message || '补卡成功');
      if (data?.record) setAttendanceRecord(data.record);
      setShowCorrectionModal(false);
    } catch (error: any) { message.error(error.message || '补卡失败'); }
    finally { setCorrectionLoading(false); }
  };

  const handleDeleteEmployee = async (id: number) => {
    try {
      await apiClient.delete(`/api/employees/${id}`);
      await loadEmployees();
      setSuccessMessage('员工删除成功');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error: any) {
      setErrorMessage(error?.message || '删除员工失败，请重试');
      setTimeout(() => setErrorMessage(''), 3000);
    }
  };

  const handleAddEmployee = async () => {
    try {
      const values = await addForm.validateFields();
      await apiClient.post('/api/employees', { ...values, prior_work_years: Number(values.prior_work_years) || 0 });
      await loadEmployees();
      addForm.resetFields();
      setShowModal(false);
      setSuccessMessage('员工添加成功');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error: any) {
      if (error?.errorFields) return; // form validation error
      setErrorMessage(error?.message || '添加员工失败');
      setTimeout(() => setErrorMessage(''), 3000);
    }
  };

  const handleEditEmployee = (employee: Employee) => {
    editForm.setFieldsValue({ ...employee, status: employee.status || 'NORMAL' });
    setShowEditModal(true);
  };

  const handleUpdateEmployee = async () => {
    try {
      const values = await editForm.validateFields();
      const id = editForm.getFieldValue('id');
      await apiClient.put(`/api/employees/${id}`, { ...values, prior_work_years: Number(values.prior_work_years) || 0 });
      await loadEmployees();
      setShowEditModal(false);
      setSuccessMessage('员工更新成功');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error: any) {
      if (error?.errorFields) return;
      setErrorMessage(error?.message || '更新员工失败');
      setTimeout(() => setErrorMessage(''), 3000);
    }
  };

  const handleAvatarUpload = async (id: number, file: File) => {
    const formData = new FormData();
    formData.append('avatar', file);
    try {
      await apiClient.post(`/api/employees/${id}/avatar`, formData);
      await loadEmployees();
      setSuccessMessage('头像上传成功');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error: any) {
      setErrorMessage(error?.message || '头像上传失败');
      setTimeout(() => setErrorMessage(''), 3000);
    }
  };

  const handleExportExcel = async () => {
    try {
      const blob = await apiClient.getBlob('/api/export');
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'employees.xlsx';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      setSuccessMessage('导出成功');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      setErrorMessage('导出失败，请重试');
      setTimeout(() => setErrorMessage(''), 3000);
    }
  };

  const deptColor = (dept: string) => {
    switch (dept) {
      case '研发部': case '技术部': return '#0d9488';
      case '设计部': return '#8b5cf6';
      case '市场部': return '#f59e0b';
      case '销售部': return '#3b82f6';
      default: return '#64748b';
    }
  };

  const columns = [
    {
      title: '头像', dataIndex: 'avatar_path', key: 'avatar', width: 70,
      render: (text: string, record: Employee) => (
        <Avatar src={text ? `http://localhost:3001/uploads${text}` : undefined}
          style={{ backgroundColor: deptColor(record.department), color: '#fff' }}>
          {!text ? record.name.charAt(0) : ''}
        </Avatar>
      ),
    },
    { title: '姓名', dataIndex: 'name', key: 'name', width: 100 },
    { title: '职位', dataIndex: 'position', key: 'position', width: 120 },
    {
      title: '部门', dataIndex: 'department', key: 'department', width: 100,
      render: (text: string) => <Tag color={deptColor(text)}>{text}</Tag>,
    },
    { title: '入职日期', dataIndex: 'hire_date', key: 'hire_date', width: 120 },
    {
      title: '累计总工龄', dataIndex: 'totalWorkYears', key: 'totalWorkYears', width: 110,
      render: (v: number | undefined) => `${Number(v) || 0}年`,
    },
    {
      title: '本年度法定年假', dataIndex: 'annualLeaveTotal', key: 'annualLeaveTotal', width: 130,
      render: (v: number | undefined) => renderAnnualLeaveTag(v),
    },
    {
      title: '当前状态', dataIndex: 'status', key: 'status', width: 130,
      render: (v: EmployeeStatusCode | undefined) => renderEmployeeStatusTag(v),
    },
    {
      title: '操作', key: 'action', width: 160,
      render: (_: any, record: Employee) => (
        <Space size="small">
          <Button type="primary" size="small" icon={<EditOutlined />} onClick={() => handleEditEmployee(record)}>编辑</Button>
          <Popconfirm title="确定要删除此条记录吗？" onConfirm={() => handleDeleteEmployee(record.id)} okText="确定" cancelText="取消">
            <Button danger size="small" icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="employee-management">
      {errorMessage && <div className="toast error">{errorMessage}</div>}
      {successMessage && <div className="toast success">{successMessage}</div>}

      {/* ====== Clock Card ====== */}
      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <Title level={5} style={{ margin: 0 }}>
              <ClockCircleOutlined style={{ marginRight: 8 }} />考勤打卡
            </Title>
            <Text type="secondary" style={{ fontSize: 13 }}>
              当前时间: {currentTime.toLocaleString('zh-CN')}
            </Text>
          </div>
          <Space size={12} wrap>
            <Select
              placeholder="请选择员工"
              value={selectedEmployeeId || undefined}
              onChange={(val) => handleEmployeeSelect(val)}
              style={{ width: 160 }}
              allowClear
              options={clockableEmployees.map((e) => ({ label: e.name, value: e.id }))}
            />
            {selectedEmployeeId && (
              <>
                <Button type="primary" loading={attendanceLoading} onClick={() => handleClock(selectedEmployeeId)}>
                  {attendanceRecord?.clock_in && !attendanceRecord?.clock_out ? '下班打卡' : '上班打卡'}
                </Button>
                <Button icon={<EditTwoTone />} onClick={() => openCorrectionModal('in')}>补上班卡</Button>
                <Button icon={<EditTwoTone />} onClick={() => openCorrectionModal('out')}>补下班卡</Button>
              </>
            )}
          </Space>
        </div>

        {selectedEmployeeId && (
          <div style={{ marginTop: 16, padding: 16, background: '#f8fafc', borderRadius: 8, border: '1px solid var(--color-border-light, #f1f5f9)' }}>
            <Text strong style={{ display: 'block', marginBottom: 10 }}>今日打卡记录</Text>
            {attendanceRecord ? (
              <Space direction="vertical" size={4}>
                <Text>
                  上班时间: {attendanceRecord.clock_in || '未打卡'}
                  {attendanceRecord.status_in && <Tag color={attendanceRecord.status_in === '正常' ? 'success' : 'error'} style={{ marginLeft: 8 }}>{attendanceRecord.status_in}</Tag>}
                </Text>
                <Text>
                  下班时间: {attendanceRecord.clock_out || '未打卡'}
                  {attendanceRecord.status_out && <Tag color={attendanceRecord.status_out === '正常' ? 'success' : 'error'} style={{ marginLeft: 8 }}>{attendanceRecord.status_out}</Tag>}
                </Text>
              </Space>
            ) : <Text type="secondary">暂无打卡记录</Text>}
          </div>
        )}
      </Card>

      {/* ====== Search & Actions ====== */}
      <Card style={{ marginBottom: 20 }}>
        <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
          <Space wrap>
            <Input
              prefix={<SearchOutlined />}
              placeholder="搜索员工..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ width: 220 }}
              allowClear
            />
            <Select
              placeholder="所有部门"
              value={departmentFilter || undefined}
              onChange={(val) => setDepartmentFilter(val || '')}
              style={{ width: 150 }}
              allowClear
              loading={departmentsLoading}
              options={departments.map((d) => ({ label: d, value: d }))}
            />
          </Space>
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => { addForm.resetFields(); setShowModal(true); }}>
              新增员工
            </Button>
            <Button onClick={handleExportExcel}>导出 Excel</Button>
          </Space>
        </Space>
      </Card>

      {/* ====== Employee Table ====== */}
      <Table
        dataSource={employees}
        columns={columns}
        rowKey="id"
        loading={loading}
        locale={{ emptyText: <Empty description="暂无数据" /> }}
        scroll={{ x: '100%' }}
        pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total) => `共 ${total} 人` }}
      />

      {/* ====== Add Employee Modal ====== */}
      <Modal title="新增员工" open={showModal} onCancel={() => setShowModal(false)} onOk={handleAddEmployee} okText="提交" destroyOnHidden width={520}>
        <Form form={addForm} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="name" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}>
            <Input placeholder="请输入姓名" />
          </Form.Item>
          <Form.Item name="position" label="职位" rules={[{ required: true, message: '请输入职位' }]}>
            <Input placeholder="请输入职位" />
          </Form.Item>
          <Form.Item name="department" label="部门">
            <Select placeholder="请选择部门" options={departments.map((d) => ({ label: d, value: d }))} loading={departmentsLoading} />
          </Form.Item>
          <Form.Item name="hire_date" label="入职日期">
            <DatePicker style={{ width: '100%' }} placeholder="请选择入职日期" />
          </Form.Item>
          <Form.Item name="prior_work_years" label="入职前累计工龄（年）" initialValue={0}>
            <Select options={Array.from({ length: 41 }, (_, i) => ({ label: `${i}年`, value: i }))} />
          </Form.Item>
          <Form.Item name="status" label="员工状态" initialValue="NORMAL">
            <Select options={EMPLOYEE_STATUS_OPTIONS.map((o) => ({ label: o.label, value: o.value }))} />
          </Form.Item>
        </Form>
      </Modal>

      {/* ====== Edit Employee Modal ====== */}
      <Modal title="编辑员工" open={showEditModal} onCancel={() => setShowEditModal(false)} onOk={handleUpdateEmployee} okText="保存" destroyOnHidden width={520}>
        <Form form={editForm} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="id" hidden><Input /></Form.Item>
          <Form.Item label="头像">
            <Space align="center" size={16}>
              <Avatar size={64} src={editForm.getFieldValue('avatar_path') ? `http://localhost:3001/uploads${editForm.getFieldValue('avatar_path')}` : undefined}
                style={{ backgroundColor: deptColor(editForm.getFieldValue('department') || '') }}>
                {!editForm.getFieldValue('avatar_path') ? editForm.getFieldValue('name')?.charAt(0) : ''}
              </Avatar>
              <Upload
                showUploadList={false}
                accept="image/*"
                beforeUpload={(file) => {
                  const id = editForm.getFieldValue('id');
                  if (id) handleAvatarUpload(id, file);
                  return false;
                }}
              >
                <Button icon={<PlusOutlined />}>上传头像</Button>
              </Upload>
            </Space>
          </Form.Item>
          <Form.Item name="name" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}>
            <Input placeholder="请输入姓名" />
          </Form.Item>
          <Form.Item name="position" label="职位" rules={[{ required: true, message: '请输入职位' }]}>
            <Input placeholder="请输入职位" />
          </Form.Item>
          <Form.Item name="department" label="部门">
            <Select placeholder="请选择部门" options={departments.map((d) => ({ label: d, value: d }))} loading={departmentsLoading} />
          </Form.Item>
          <Form.Item name="hire_date" label="入职日期">
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="prior_work_years" label="入职前累计工龄（年）">
            <Select options={Array.from({ length: 41 }, (_, i) => ({ label: `${i}年`, value: i }))} />
          </Form.Item>
          <Form.Item name="status" label="员工状态">
            <Select options={EMPLOYEE_STATUS_OPTIONS.map((o) => ({ label: o.label, value: o.value }))} />
          </Form.Item>
        </Form>
      </Modal>

      {/* ====== Correction Modal ====== */}
      <Modal
        title={correctionType === 'in' ? '补上班卡' : '补下班卡'}
        open={showCorrectionModal}
        onOk={handleSubmitCorrection}
        onCancel={() => setShowCorrectionModal(false)}
        confirmLoading={correctionLoading}
        okText="确定"
        destroyOnHidden
      >
        <Space direction="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 6, fontWeight: 500, fontSize: 13 }}>日期</label>
            <DatePicker
              value={correctionDate ? dayjs(correctionDate) : null}
              onChange={(date) => setCorrectionDate(date ? date.format('YYYY-MM-DD') : '')}
              style={{ width: '100%' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 6, fontWeight: 500, fontSize: 13 }}>时间</label>
            <DatePicker
              picker="time"
              value={correctionTime ? dayjs(correctionTime, 'HH:mm:ss') : null}
              onChange={(time) => {
                if (time) {
                  const t = time.format('HH:mm:ss');
                  setCorrectionTime(t);
                }
              }}
              format="HH:mm:ss"
              style={{ width: '100%' }}
            />
          </div>
        </Space>
      </Modal>
    </div>
  );
};

export default EmployeeList;
