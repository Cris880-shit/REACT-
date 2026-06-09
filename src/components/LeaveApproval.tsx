import React, { useEffect, useState } from 'react';
import { Card, Table, Space, Button, Tag, message, Select, DatePicker, Modal, Descriptions } from 'antd';
import { CheckOutlined, CloseOutlined, FileTextOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { apiClient } from '@/utils/apiClient';

const { Option } = Select;

const LeaveApproval: React.FC = () => {
  const [leaveList, setLeaveList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [previewItem, setPreviewItem] = useState<any>(null);

  const loadLeaves = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<any[]>('/api/leaves');
      if (data) {
        const filtered = data.filter((item: any) => {
          const statusMatch = !statusFilter || item.status === statusFilter;
          const dateMatch = !selectedDate || (item.start_date <= selectedDate && item.end_date >= selectedDate);
          return statusMatch && dateMatch;
        });
        setLeaveList(filtered);
      }
    } catch (error) {
      console.error('load leaves error', error);
      message.error('获取请假列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeaves();
  }, [statusFilter, selectedDate]);

  const handleApprove = async (id: number, status: 'approved' | 'rejected') => {
    try {
      const data = await apiClient.post<{ success: boolean; message?: string }>('/api/leaves/approve', { id, status });
      if (!data) return;
      if (data.success === false) {
        message.warning(data.message || '该申请已被处理');
      } else {
        message.success(data.message || '操作成功');
      }
      loadLeaves();
    } catch (error) {
      console.error('approve error', error);
      message.error('审批失败');
    }
  };

  const columns = [
    { title: '员工', dataIndex: 'employee_name', key: 'employee_name' },
    { title: '部门', dataIndex: 'employee_department', key: 'employee_department' },
    { title: '职位', dataIndex: 'employee_position', key: 'employee_position' },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      render: (value: string) => <Tag color="blue">{value}</Tag>,
    },
    {
      title: '请假时间',
      key: 'date_range',
      render: (_: any, record: any) => `${record.start_date} ~ ${record.end_date}`,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => {
        const color = value === 'approved' ? 'green' : value === 'rejected' ? 'red' : 'gold';
        return <Tag color={color}>{value === 'pending' ? '待审批' : value === 'approved' ? '已批准' : '已拒绝'}</Tag>;
      },
    },
    {
      title: '操作',
      key: 'action',
      render: (_: any, record: any) => (
        <Space>
          <Button size="small" icon={<FileTextOutlined />} onClick={() => setPreviewItem(record)}>详情</Button>
          {record.status === 'pending' && (
            <>
              <Button type="primary" size="small" icon={<CheckOutlined />} onClick={() => handleApprove(record.id, 'approved')}>批准</Button>
              <Button danger size="small" icon={<CloseOutlined />} onClick={() => handleApprove(record.id, 'rejected')}>拒绝</Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <Card title="请假审批" bordered={false}>
      <Space style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        <Select value={statusFilter} onChange={setStatusFilter} style={{ width: 140 }}>
          <Option value="">全部状态</Option>
          <Option value="pending">待审批</Option>
          <Option value="approved">已批准</Option>
          <Option value="rejected">已拒绝</Option>
        </Select>
        <DatePicker
          placeholder="筛选日期"
          value={selectedDate ? dayjs(selectedDate) : null}
          onChange={(date) => setSelectedDate(date ? date.format('YYYY-MM-DD') : '')}
        />
        <Button onClick={loadLeaves}>刷新</Button>
      </Space>

      <Table rowKey="id" columns={columns} dataSource={leaveList} loading={loading} />

      <Modal open={!!previewItem} onCancel={() => setPreviewItem(null)} footer={null} title="请假详情">
        {previewItem && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="员工">{previewItem.employee_name}</Descriptions.Item>
            <Descriptions.Item label="部门">{previewItem.employee_department}</Descriptions.Item>
            <Descriptions.Item label="职位">{previewItem.employee_position}</Descriptions.Item>
            <Descriptions.Item label="类型">{previewItem.type}</Descriptions.Item>
            <Descriptions.Item label="开始日期">{previewItem.start_date}</Descriptions.Item>
            <Descriptions.Item label="结束日期">{previewItem.end_date}</Descriptions.Item>
            <Descriptions.Item label="原因">{previewItem.reason || '无'}</Descriptions.Item>
            <Descriptions.Item label="状态">{previewItem.status}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </Card>
  );
};

export default LeaveApproval;
