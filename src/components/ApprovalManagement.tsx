import React, { useEffect, useMemo, useState } from 'react';
import { Card, Table, Space, Button, Tag, message, Modal, Descriptions, Tabs, Badge, Statistic, Row, Col } from 'antd';
import { CheckOutlined, CloseOutlined, FileTextOutlined } from '@ant-design/icons';
import { apiClient } from '@/utils/apiClient';

type LeaveCorrectionItem = {
  id: number;
  kind: 'leave' | 'correction' | 'early_leave';
  employee_name: string;
  employee_department: string;
  employee_position: string;
  status: string;
  start_date?: string;
  end_date?: string;
  correction_date?: string;
  correction_time?: string;
  reason?: string;
};

type AppealItem = {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_department: string;
  employee_position: string;
  date: string;
  original_status: string;
  reason: string;
  status: string;
  created_at: string;
};

type OvertimeItem = {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_department: string;
  employee_position: string;
  date: string;
  duration: number;
  type: 'flex' | 'cash';
  reason: string;
  status: string;
  created_at: string;
  is_holiday_overtime?: boolean;
  holiday_label?: string | null;
};

/** Tab 标签：文字在左，Badge 在右，避免 offset 遮挡首字 */
const renderTabLabel = (text: string, count: number) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      whiteSpace: 'nowrap',
    }}
  >
    {text}
    <Badge count={count} size="small" />
  </span>
);

const ApprovalManagement: React.FC = () => {
  const [list, setList] = useState<LeaveCorrectionItem[]>([]);
  const [appealList, setAppealList] = useState<AppealItem[]>([]);
  const [overtimeList, setOvertimeList] = useState<OvertimeItem[]>([]);
  const [earlyLeaveList, setEarlyLeaveList] = useState<LeaveCorrectionItem[]>([]);
  const [earlyLeaveLoading, setEarlyLeaveLoading] = useState(false);
  const [earlyLeaveHandlingId, setEarlyLeaveHandlingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [appealLoading, setAppealLoading] = useState(false);
  const [overtimeLoading, setOvertimeLoading] = useState(false);
  const [previewItem, setPreviewItem] = useState<LeaveCorrectionItem | null>(null);
  const [appealHandlingId, setAppealHandlingId] = useState<number | null>(null);
  const [overtimeHandlingId, setOvertimeHandlingId] = useState<number | null>(null);

  const loadList = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<{
        leaveRequests?: LeaveCorrectionItem[];
        correctionRequests?: LeaveCorrectionItem[];
        earlyLeaveRequests?: LeaveCorrectionItem[];
      }>('/api/applications/pending');
      const merged = [
        ...(data?.leaveRequests || []).map((item) => ({ ...item, kind: 'leave' as const })),
        ...(data?.correctionRequests || []).map((item) => ({ ...item, kind: 'correction' as const })),
      ];
      setList(merged);
      setEarlyLeaveList(
        (data?.earlyLeaveRequests || []).map((item) => ({ ...item, kind: 'early_leave' as const })),
      );
    } catch (error) {
      console.error('load approvals error', error);
      message.error('获取审批列表失败');
    } finally {
      setLoading(false);
    }
  };

  const loadAppeals = async () => {
    setAppealLoading(true);
    try {
      const data = await apiClient.get<AppealItem[]>('/api/admin/appeals?status=pending');
      setAppealList(Array.isArray(data) ? data : []);
    } catch (error: any) {
      message.error(error.message || '获取考勤申诉列表失败');
      setAppealList([]);
    } finally {
      setAppealLoading(false);
    }
  };

  const loadOvertime = async () => {
    setOvertimeLoading(true);
    try {
      const data = await apiClient.get<OvertimeItem[]>('/api/admin/overtime?status=pending');
      setOvertimeList(Array.isArray(data) ? data : []);
    } catch (error: any) {
      message.error(error.message || '获取加班申请列表失败');
      setOvertimeList([]);
    } finally {
      setOvertimeLoading(false);
    }
  };

  const loadEarlyLeave = async () => {
    setEarlyLeaveLoading(true);
    try {
      const data = await apiClient.get<LeaveCorrectionItem[]>('/api/admin/early-leave?status=pending');
      setEarlyLeaveList(
        Array.isArray(data) ? data.map((item) => ({ ...item, kind: 'early_leave' as const })) : [],
      );
    } catch (error: any) {
      message.error(error.message || '获取早退申请失败');
      setEarlyLeaveList([]);
    } finally {
      setEarlyLeaveLoading(false);
    }
  };

  const notifyPendingCountChanged = () => {
    window.dispatchEvent(new Event('admin-pending-approvals-changed'));
  };

  const loadAll = async () => {
    await Promise.all([loadList(), loadAppeals(), loadOvertime(), loadEarlyLeave()]);
    notifyPendingCountChanged();
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (window.location.pathname.includes('/approval-management') || window.location.pathname.includes('/approval')) {
      loadAll();
    }
  }, [window.location.pathname]);

  const handleAction = async (id: number, action: 'approve' | 'reject') => {
    try {
      const row = list.find((item) => item.id === id);
      const kind = row?.kind || 'leave';
      const data = await apiClient.put<{ success: boolean; message?: string }>(
        `/api/applications/${kind}/${id}/${action}`,
      );
      if (data) {
        if (data.success === false) {
          message.warning(data.message || '该申请已被处理');
        } else {
          message.success(data.message || '审批完成');
        }
        await loadAll();
      }
    } catch (error: any) {
      console.error('approval action error', error);
      message.error(error?.message || '审批失败');
    }
  };

  const handleAppeal = async (id: number, action: 'approved' | 'rejected') => {
    setAppealHandlingId(id);
    try {
      const data = await apiClient.post<{ success: boolean; message?: string }>(
        `/api/admin/appeals/${id}/handle`,
        { action },
      );
      if (data) {
        if (data.success === false) {
          message.warning(data.message || '该申诉已被处理');
        } else {
          message.success(data.message || '处理完成');
        }
        await loadAll();
      }
    } catch (error: any) {
      message.error(error.message || '处理申诉失败');
    } finally {
      setAppealHandlingId(null);
    }
  };

  const handleEarlyLeave = async (id: number, action: 'approved' | 'rejected') => {
    setEarlyLeaveHandlingId(id);
    try {
      const data = await apiClient.post<{ success: boolean; message?: string }>(
        `/api/admin/early-leave/${id}/handle`,
        { action },
      );
      if (data?.success === false) {
        message.warning(data.message || '该早退申请已被处理');
      } else {
        message.success(data?.message || '审批完成');
      }
      await loadAll();
    } catch (error: any) {
      message.error(error.message || '早退审批失败');
    } finally {
      setEarlyLeaveHandlingId(null);
    }
  };

  const handleOvertime = async (id: number, action: 'approved' | 'rejected') => {
    setOvertimeHandlingId(id);
    try {
      const data = await apiClient.post<{ success: boolean; message?: string }>(
        `/api/admin/overtime/${id}/handle`,
        { action },
      );
      if (data) {
        if (data.success === false) {
          message.warning(data.message || '该加班申请已被处理');
        } else {
          message.success(data.message || '审批完成');
        }
        await loadAll();
      }
    } catch (error: any) {
      message.error(error.message || '加班审批失败');
    } finally {
      setOvertimeHandlingId(null);
    }
  };

  const leaveList = useMemo(() => list.filter((item) => item.kind === 'leave'), [list]);
  const correctionList = useMemo(() => list.filter((item) => item.kind === 'correction'), [list]);

  const earlyLeaveColumns = [
    { title: '员工', dataIndex: 'employee_name', key: 'employee_name' },
    { title: '部门', dataIndex: 'employee_department', key: 'employee_department' },
    { title: '早退日期', dataIndex: 'correction_date', key: 'correction_date' },
    {
      title: '预计离司',
      dataIndex: 'correction_time',
      key: 'correction_time',
      render: (value: string) => value || '-',
    },
    { title: '原因', dataIndex: 'reason', key: 'reason', ellipsis: true },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: LeaveCorrectionItem) => (
        <Space>
          <Button
            type="primary"
            size="small"
            icon={<CheckOutlined />}
            loading={earlyLeaveHandlingId === record.id}
            onClick={() => handleEarlyLeave(record.id, 'approved')}
          >
            通过
          </Button>
          <Button
            danger
            size="small"
            icon={<CloseOutlined />}
            loading={earlyLeaveHandlingId === record.id}
            onClick={() => handleEarlyLeave(record.id, 'rejected')}
          >
            拒绝
          </Button>
        </Space>
      ),
    },
  ];

  const createColumns = (kind: 'leave' | 'correction') => [
    { title: '员工', dataIndex: 'employee_name', key: 'employee_name' },
    { title: '部门', dataIndex: 'employee_department', key: 'employee_department' },
    { title: '职位', dataIndex: 'employee_position', key: 'employee_position' },
    {
      title: '类型',
      dataIndex: 'kind',
      key: 'kind',
      render: (value: string) => <Tag color={value === 'leave' ? 'blue' : 'gold'}>{value === 'leave' ? '请假' : '补卡'}</Tag>,
    },
    {
      title: kind === 'leave' ? '开始日期' : '补卡日期',
      dataIndex: kind === 'leave' ? 'start_date' : 'correction_date',
      key: 'start_date',
      render: (value: string) => value || '-',
    },
    {
      title: kind === 'leave' ? '结束日期' : '补卡时间',
      dataIndex: kind === 'leave' ? 'end_date' : 'correction_time',
      key: 'end_date',
      render: (value: string) => value || '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => <Tag color={value === 'pending' ? 'gold' : 'default'}>{value === 'pending' ? '待审批' : value}</Tag>,
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: LeaveCorrectionItem) => (
        <Space>
          <Button size="small" icon={<FileTextOutlined />} onClick={() => setPreviewItem(record)}>详情</Button>
          <Button type="primary" size="small" icon={<CheckOutlined />} onClick={() => handleAction(record.id, 'approve')}>通过</Button>
          <Button danger size="small" icon={<CloseOutlined />} onClick={() => handleAction(record.id, 'reject')}>拒绝</Button>
        </Space>
      ),
    },
  ];

  const appealColumns = [
    { title: '员工', dataIndex: 'employee_name', key: 'employee_name' },
    { title: '部门', dataIndex: 'employee_department', key: 'employee_department' },
    { title: '异常日期', dataIndex: 'date', key: 'date' },
    {
      title: '原考勤状态',
      dataIndex: 'original_status',
      key: 'original_status',
      render: (value: string) => <Tag color="red">{value}</Tag>,
    },
    { title: '申诉原因', dataIndex: 'reason', key: 'reason', ellipsis: true },
    {
      title: '提交时间',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (value: string) => (value ? value.replace('T', ' ').slice(0, 19) : '-'),
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: AppealItem) => (
        <Space>
          <Button
            type="primary"
            size="small"
            icon={<CheckOutlined />}
            loading={appealHandlingId === record.id}
            onClick={() => handleAppeal(record.id, 'approved')}
          >
            通过
          </Button>
          <Button
            danger
            size="small"
            icon={<CloseOutlined />}
            loading={appealHandlingId === record.id}
            onClick={() => handleAppeal(record.id, 'rejected')}
          >
            拒绝
          </Button>
        </Space>
      ),
    },
  ];

  const overtimeColumns = [
    { title: '员工', dataIndex: 'employee_name', key: 'employee_name' },
    { title: '部门', dataIndex: 'employee_department', key: 'employee_department' },
    {
      title: '加班日期',
      dataIndex: 'date',
      key: 'date',
    },
    {
      title: '时长(h)',
      dataIndex: 'duration',
      key: 'duration',
      render: (v: number) => `${v} 小时`,
    },
    {
      title: '补偿类型',
      dataIndex: 'type',
      key: 'type',
      render: (v: string, record: OvertimeItem) => (
        <Space size={4}>
          <Tag color={v === 'cash' ? 'green' : 'blue'}>{v === 'cash' ? '加班费' : '转为调休'}</Tag>
          {record.is_holiday_overtime && (
            <Tag color="volcano">节假日×2</Tag>
          )}
        </Space>
      ),
    },
    { title: '原因', dataIndex: 'reason', key: 'reason', ellipsis: true },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: OvertimeItem) => (
        <Space>
          <Button
            type="primary"
            size="small"
            icon={<CheckOutlined />}
            loading={overtimeHandlingId === record.id}
            onClick={() => handleOvertime(record.id, 'approved')}
          >
            通过
          </Button>
          <Button
            danger
            size="small"
            icon={<CloseOutlined />}
            loading={overtimeHandlingId === record.id}
            onClick={() => handleOvertime(record.id, 'rejected')}
          >
            拒绝
          </Button>
        </Space>
      ),
    },
  ];

  const pendingCount = list.length + appealList.length + overtimeList.length + earlyLeaveList.length;

  return (
    <Card title="审批中心" bordered={false}>
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} md={4}><Card><Statistic title="待审批总数" value={pendingCount} /></Card></Col>
        <Col xs={24} md={5}><Card><Statistic title="请假申请" value={leaveList.length} /></Card></Col>
        <Col xs={24} md={5}><Card><Statistic title="补卡申请" value={correctionList.length} /></Card></Col>
        <Col xs={24} md={5}><Card><Statistic title="考勤申诉" value={appealList.length} /></Card></Col>
        <Col xs={24} md={4}><Card><Statistic title="早退申请" value={earlyLeaveList.length} /></Card></Col>
        <Col xs={24} md={4}><Card><Statistic title="加班申请" value={overtimeList.length} /></Card></Col>
      </Row>

      <Tabs
        defaultActiveKey="leave"
        items={[
          {
            key: 'leave',
            label: renderTabLabel('请假审批', leaveList.length),
            children: <Table rowKey="id" columns={createColumns('leave')} dataSource={leaveList} loading={loading} />,
          },
          {
            key: 'correction',
            label: renderTabLabel('补卡审批', correctionList.length),
            children: <Table rowKey="id" columns={createColumns('correction')} dataSource={correctionList} loading={loading} />,
          },
          {
            key: 'early_leave',
            label: renderTabLabel('早退申请审批', earlyLeaveList.length),
            children: (
              <Table
                rowKey="id"
                columns={earlyLeaveColumns}
                dataSource={earlyLeaveList}
                loading={earlyLeaveLoading}
                locale={{ emptyText: '暂无待审批早退申请' }}
              />
            ),
          },
          {
            key: 'appeal',
            label: renderTabLabel('考勤申诉审批', appealList.length),
            children: (
              <Table
                rowKey="id"
                columns={appealColumns}
                dataSource={appealList}
                loading={appealLoading}
                locale={{ emptyText: '暂无待处理申诉' }}
              />
            ),
          },
          {
            key: 'overtime',
            label: renderTabLabel('加班申请审批', overtimeList.length),
            children: (
              <Table
                rowKey="id"
                columns={overtimeColumns}
                dataSource={overtimeList}
                loading={overtimeLoading}
                locale={{ emptyText: '暂无待审批加班申请' }}
              />
            ),
          },
        ]}
      />

      <Modal open={!!previewItem} onCancel={() => setPreviewItem(null)} footer={null} title="审批详情">
        {previewItem && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="员工">{previewItem.employee_name}</Descriptions.Item>
            <Descriptions.Item label="部门">{previewItem.employee_department}</Descriptions.Item>
            <Descriptions.Item label="职位">{previewItem.employee_position}</Descriptions.Item>
            <Descriptions.Item label="类型">{previewItem.kind === 'leave' ? '请假' : '补卡'}</Descriptions.Item>
            <Descriptions.Item label={previewItem.kind === 'leave' ? '开始日期' : '补卡日期'}>
              {previewItem.kind === 'leave' ? previewItem.start_date : previewItem.correction_date}
            </Descriptions.Item>
            <Descriptions.Item label={previewItem.kind === 'leave' ? '结束日期' : '补卡时间'}>
              {previewItem.kind === 'leave' ? previewItem.end_date : previewItem.correction_time}
            </Descriptions.Item>
            <Descriptions.Item label="原因">{previewItem.reason || '无'}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </Card>
  );
};

export default ApprovalManagement;
