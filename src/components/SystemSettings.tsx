import React, { useEffect, useState } from 'react';
import { Card, Typography, Form, TimePicker, Button, message, InputNumber, Space, Divider } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { apiClient } from '@/utils/apiClient';

const { Title, Text, Paragraph } = Typography;

const SystemSettings: React.FC = () => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncYear, setSyncYear] = useState(dayjs().year() + 1);
  const [syncing, setSyncing] = useState(false);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        message.error('未登录，请先登录');
        window.dispatchEvent(new Event('auth-expired'));
        return;
      }
      const data = await apiClient.get<{ work_start_time: string; work_end_time: string }>('/api/settings/attendance');
      if (data) {
        form.setFieldsValue({
          work_start_time: dayjs(data.work_start_time, 'HH:mm:ss'),
          work_end_time: dayjs(data.work_end_time, 'HH:mm:ss'),
        });
      }
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const token = localStorage.getItem('token');
      if (!token) {
        message.error('未登录，请先登录');
        window.dispatchEvent(new Event('auth-expired'));
        return;
      }
      const data = await apiClient.put<{ message?: string }>('/api/settings/attendance', {
        work_start_time: values.work_start_time.format('HH:mm:ss'),
        work_end_time: values.work_end_time.format('HH:mm:ss'),
      });
      message.success(data?.message || '保存成功');
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncCalendar = async () => {
    setSyncing(true);
    try {
      const data = await apiClient.post<{ message?: string; count?: number; source?: string }>(
        '/api/calendar/sync',
        { year: syncYear, source: 'auto' },
      );
      message.success(data?.message || `${syncYear} 年历法已同步`);
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div>
      <Title level={4}>系统设置</Title>
      <Card loading={loading} style={{ maxWidth: 520 }}>
        <Form layout="vertical" form={form}>
          <Form.Item
            label="上班时间"
            name="work_start_time"
            rules={[{ required: true, message: '请选择上班时间' }]}
          >
            <TimePicker format="HH:mm:ss" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            label="下班时间"
            name="work_end_time"
            rules={[{ required: true, message: '请选择下班时间' }]}
          >
            <TimePicker format="HH:mm:ss" style={{ width: '100%' }} />
          </Form.Item>
          <Button type="primary" onClick={handleSave} loading={saving}>
            保存规则
          </Button>
        </Form>
      </Card>

      <Card title="历法同步（管理员）" style={{ maxWidth: 520, marginTop: 16 }}>
        <Paragraph type="secondary" style={{ marginBottom: 12 }}>
          从公共节假日 API 拉取指定年份全国放假安排并写入数据库；无法出网时自动使用本地{' '}
          <Text code>holidays_archive.json</Text> 兜底。员工日历切换年份时将按年加载规则。
        </Paragraph>
        <Space wrap>
          <InputNumber
            min={2000}
            max={2100}
            value={syncYear}
            onChange={(v) => setSyncYear(Number(v) || dayjs().year())}
            addonBefore="年份"
            style={{ width: 160 }}
          />
          <Button type="primary" icon={<SyncOutlined />} loading={syncing} onClick={handleSyncCalendar}>
            同步新年历法
          </Button>
        </Space>
        <Divider style={{ margin: '12px 0' }} />
        <Text type="secondary">建议每年年初同步下一年（如 2027）；已存在数据将被覆盖更新。</Text>
      </Card>
    </div>
  );
};

export default SystemSettings;
