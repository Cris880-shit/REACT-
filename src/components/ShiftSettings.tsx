import React, { useEffect, useMemo, useState } from 'react';
import { apiClient } from '@/utils/apiClient';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Form,
  Input,
  InputNumber,
  List,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import dayjs from 'dayjs';

const { Title, Text } = Typography;

type ShiftItem = {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  grace_period_minutes: number;
};

type HolidayItem = {
  date: string;
  name: string;
};

type EmployeeShiftItem = {
  employee_id: number;
  employee_name: string;
  shift_id: number;
  shift_name: string;
};

const ShiftSettings: React.FC = () => {
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [assignments, setAssignments] = useState<EmployeeShiftItem[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<ShiftItem | null>(null);
  const [shiftForm] = Form.useForm();
  const [holidayForm] = Form.useForm();
  const [assignForm] = Form.useForm();

  const fetchWithAuth = async (path: string, options: RequestInit = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    if (method === 'GET') return apiClient.get<any>(path, options);
    if (method === 'POST') return apiClient.post<any>(path, options.body, options);
    if (method === 'PUT') return apiClient.put<any>(path, options.body, options);
    return apiClient.delete<any>(path, options);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [shiftData, holidayData, assignmentData, employeeData] = await Promise.all([
        fetchWithAuth('/api/shifts'),
        fetchWithAuth('/api/holidays'),
        fetchWithAuth('/api/employee-shifts'),
        fetchWithAuth('/api/employees'),
      ]);
      setShifts(Array.isArray(shiftData) ? shiftData : []);
      setHolidays(Array.isArray(holidayData) ? holidayData : []);
      setAssignments(Array.isArray(assignmentData) ? assignmentData : []);
      setEmployees(Array.isArray(employeeData) ? employeeData : []);
    } catch (error: any) {
      message.error(error.message || '加载排班数据失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveShift = async (values: any) => {
    const payload = {
      name: values.name,
      start_time: values.start_time,
      end_time: values.end_time,
      grace_period_minutes: values.grace_period_minutes || 0,
    };

    if (editingShift) {
      await fetchWithAuth(`/api/shifts/${editingShift.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      message.success('班次已更新');
    } else {
      await fetchWithAuth('/api/shifts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      message.success('班次已创建');
    }

    setShiftModalOpen(false);
    setEditingShift(null);
    shiftForm.resetFields();
    loadAll();
  };

  const saveHoliday = async (values: any) => {
    await fetchWithAuth('/api/holidays', {
      method: 'POST',
      body: JSON.stringify({ date: values.date.format('YYYY-MM-DD'), name: values.name }),
    });
    message.success('节假日已保存');
    setHolidayModalOpen(false);
    holidayForm.resetFields();
    loadAll();
  };

  const assignShift = async (values: any) => {
    await fetchWithAuth('/api/employee-shifts', {
      method: 'POST',
      body: JSON.stringify(values),
    });
    message.success('班次分配成功');
    setAssignModalOpen(false);
    assignForm.resetFields();
    loadAll();
  };

  const deleteShift = async (id: number) => {
    await fetchWithAuth(`/api/shifts/${id}`, { method: 'DELETE' });
    message.success('班次已删除');
    loadAll();
  };

  const overview = useMemo(() => {
    const assigned = new Set(assignments.map((item) => item.employee_id));
    return {
      shiftCount: shifts.length,
      holidayCount: holidays.length,
      assignedCount: assigned.size,
      unassignedCount: Math.max(employees.length - assigned.size, 0),
    };
  }, [assignments, employees.length, holidays.length, shifts.length]);

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Card
        style={{ borderRadius: 16, background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)', color: '#fff' }}
      >
        <Space direction="vertical" size={4}>
          <Title level={2} style={{ margin: 0, color: '#fff' }}>
            排班设置
          </Title>
          <Text style={{ color: '#cbd5e1' }}>企业级排班、员工分配和节假日管理中心。</Text>
        </Space>
      </Card>

      <Row gutter={16}>
        <Col xs={24} md={6}>
          <Card><Statistic title="班次数量" value={overview.shiftCount} /></Card>
        </Col>
        <Col xs={24} md={6}>
          <Card><Statistic title="节假日" value={overview.holidayCount} /></Card>
        </Col>
        <Col xs={24} md={6}>
          <Card><Statistic title="已分配员工" value={overview.assignedCount} /></Card>
        </Col>
        <Col xs={24} md={6}>
          <Card><Statistic title="未分配员工" value={overview.unassignedCount} /></Card>
        </Col>
      </Row>

      <Row gutter={16}>
        <Col xs={24} xl={12}>
          <Card
            title="班次管理"
            extra={
              <Space>
                <Button onClick={() => { setEditingShift(null); shiftForm.resetFields(); setShiftModalOpen(true); }}>新增班次</Button>
              </Space>
            }
            loading={loading}
          >
            <Table
              rowKey="id"
              dataSource={shifts}
              pagination={false}
              columns={[
                { title: '班次名称', dataIndex: 'name' },
                { title: '开始时间', dataIndex: 'start_time' },
                { title: '结束时间', dataIndex: 'end_time' },
                { title: '宽限(分钟)', dataIndex: 'grace_period_minutes' },
                {
                  title: '操作',
                  render: (_: any, row: ShiftItem) => (
                    <Space>
                      <Button type="link" onClick={() => { setEditingShift(row); shiftForm.setFieldsValue(row); setShiftModalOpen(true); }}>编辑</Button>
                      <Popconfirm title="确认删除这个班次？" onConfirm={() => deleteShift(row.id)}>
                        <Button danger type="link">删除</Button>
                      </Popconfirm>
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card
            title="员工班次分配"
            extra={<Button onClick={() => setAssignModalOpen(true)}>分配班次</Button>}
            loading={loading}
          >
            <Table
              rowKey={(row) => `${row.employee_id}-${row.shift_id}`}
              dataSource={assignments}
              pagination={false}
              columns={[
                { title: '员工', dataIndex: 'employee_name' },
                { title: '班次', dataIndex: 'shift_name' },
                {
                  title: '状态',
                  render: (_: any, row: EmployeeShiftItem) => <Tag color={row.shift_name ? 'green' : 'default'}>{row.shift_name ? '已分配' : '未分配'}</Tag>,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={16}>
        <Col xs={24} lg={12}>
          <Card title="节假日管理" extra={<Button onClick={() => setHolidayModalOpen(true)}>新增节假日</Button>} loading={loading}>
            <List
              dataSource={holidays}
              locale={{ emptyText: '暂无节假日记录' }}
              renderItem={(item) => (
                <List.Item
                  actions={[
                    <Tag color="blue" key={item.date}>{item.date}</Tag>,
                  ]}
                >
                  <List.Item.Meta
                    title={item.name}
                    description="节假日会优先于班次规则生效"
                  />
                </List.Item>
              )}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="排班总览" loading={loading}>
            <Space direction="vertical" style={{ width: '100%' }} size={12}>
              <Text>当前已创建班次：{shifts.length} 个</Text>
              <Text>节假日记录：{holidays.length} 条</Text>
              <Text>员工班次映射：{assignments.length} 条</Text>
              <Divider style={{ margin: '8px 0' }} />
              <Text type="secondary">建议先配置班次，再分配员工，最后录入节假日，以保证考勤判定稳定。</Text>
            </Space>
          </Card>
        </Col>
      </Row>

      <Modal
        open={shiftModalOpen}
        onCancel={() => { setShiftModalOpen(false); setEditingShift(null); }}
        onOk={() => shiftForm.submit()}
        okText={editingShift ? '更新班次' : '创建班次'}
        title={editingShift ? '编辑班次' : '新增班次'}
      >
        <Form form={shiftForm} layout="vertical" onFinish={saveShift} initialValues={{ grace_period_minutes: 0 }}>
          <Form.Item name="name" label="班次名称" rules={[{ required: true, message: '请输入班次名称' }]}>
            <Input placeholder="如：标准班 / 早班 / 晚班" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="start_time" label="开始时间" rules={[{ required: true, message: '请输入开始时间' }]}>
                <Input placeholder="09:00:00" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="end_time" label="结束时间" rules={[{ required: true, message: '请输入结束时间' }]}>
                <Input placeholder="18:00:00" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="grace_period_minutes" label="宽限分钟">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={assignModalOpen}
        onCancel={() => setAssignModalOpen(false)}
        onOk={() => assignForm.submit()}
        okText="保存分配"
        title="分配员工班次"
      >
        <Form form={assignForm} layout="vertical" onFinish={assignShift}>
          <Form.Item name="employee_id" label="员工" rules={[{ required: true, message: '请选择员工' }]}>
            <Select options={employees.map((item) => ({ label: `${item.name} (#${item.id})`, value: item.id }))} />
          </Form.Item>
          <Form.Item name="shift_id" label="班次" rules={[{ required: true, message: '请选择班次' }]}>
            <Select options={shifts.map((item) => ({ label: item.name, value: item.id }))} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={holidayModalOpen}
        onCancel={() => setHolidayModalOpen(false)}
        onOk={() => holidayForm.submit()}
        okText="保存节假日"
        title="新增节假日"
      >
        <Form form={holidayForm} layout="vertical" onFinish={saveHoliday}>
          <Form.Item name="date" label="日期" rules={[{ required: true, message: '请选择日期' }]}>
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="name" label="节假日名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input placeholder="如：国庆节 / 春节 / 元旦" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default ShiftSettings;
