import React, { useEffect, useState } from 'react';
import { Card, Table, Button, Form, Input, DatePicker, Space, Typography, message, Tag } from 'antd';
import { NotificationOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { apiClient } from '@/utils/apiClient';

const { Title, Paragraph } = Typography;

type NoticeItem = {
  id: number;
  title: string;
  content: string;
  effective_date: string;
  created_at: string;
  created_by?: string;
  is_active: number;
  read_count?: number;
};

const NoticeCenter: React.FC = () => {
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [form] = Form.useForm();

  const loadNotices = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<NoticeItem[]>('/api/admin/notices');
      if (data) setNotices(data);
    } catch (error: any) {
      message.error(error.message || '加载公告失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotices();
  }, []);

  const handlePublish = async (values: { title: string; content: string; effective_date: dayjs.Dayjs }) => {
    setPublishing(true);
    try {
      await apiClient.post('/api/admin/notices', {
        title: values.title,
        content: values.content,
        effective_date: values.effective_date.format('YYYY-MM-DD'),
      });
      message.success('公告发布成功，员工登录后将收到通知');
      form.resetFields();
      form.setFieldsValue({ effective_date: dayjs() });
      loadNotices();
    } catch (error: any) {
      message.error(error.message || '发布失败');
    } finally {
      setPublishing(false);
    }
  };

  const columns = [
    { title: '标题', dataIndex: 'title', key: 'title', ellipsis: true },
    { title: '生效日期', dataIndex: 'effective_date', key: 'effective_date', width: 120 },
    {
      title: '状态',
      key: 'status',
      width: 100,
      render: (_: unknown, record: NoticeItem) => (
        <Tag color={record.is_active ? 'green' : 'default'}>{record.is_active ? '生效中' : '已停用'}</Tag>
      ),
    },
    { title: '已读人数', dataIndex: 'read_count', key: 'read_count', width: 100 },
    { title: '发布人', dataIndex: 'created_by', key: 'created_by', width: 120 },
    {
      title: '内容摘要',
      dataIndex: 'content',
      key: 'content',
      ellipsis: true,
      render: (text: string) => text?.slice(0, 60) + (text?.length > 60 ? '...' : ''),
    },
  ];

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Card
        style={{
          borderRadius: 16,
          background: 'linear-gradient(135deg, #531dab 0%, #9254de 100%)',
          color: '#fff',
        }}
      >
        <Space direction="vertical" size={4}>
          <Title level={3} style={{ margin: 0, color: '#fff' }}>
            <NotificationOutlined style={{ marginRight: 8 }} />
            公告中心
          </Title>
          <Paragraph style={{ margin: 0, color: 'rgba(255,255,255,.85)' }}>
            发布公司通知，员工登录后将在首屏弹窗或顶部滚动条看到，点击「已读」后不再显示。
          </Paragraph>
        </Space>
      </Card>

      <Card title="发布新公告" style={{ borderRadius: 12 }}>
        <Form
          form={form}
          layout="vertical"
          onFinish={handlePublish}
          initialValues={{ effective_date: dayjs() }}
        >
          <Form.Item name="title" label="标题" rules={[{ required: true, message: '请输入公告标题' }]}>
            <Input placeholder="例如：五一劳动节放假安排" maxLength={100} showCount />
          </Form.Item>
          <Form.Item name="content" label="内容" rules={[{ required: true, message: '请输入公告内容' }]}>
            <Input.TextArea rows={5} placeholder="请输入公告正文..." maxLength={2000} showCount />
          </Form.Item>
          <Form.Item
            name="effective_date"
            label="生效日期"
            rules={[{ required: true, message: '请选择生效日期' }]}
          >
            <DatePicker style={{ width: 200 }} />
          </Form.Item>
          <Button type="primary" htmlType="submit" icon={<PlusOutlined />} loading={publishing}>
            发布公告
          </Button>
        </Form>
      </Card>

      <Card title="历史公告" style={{ borderRadius: 12 }}>
        <Table rowKey="id" columns={columns} dataSource={notices} loading={loading} pagination={{ pageSize: 8 }} />
      </Card>
    </div>
  );
};

export default NoticeCenter;
