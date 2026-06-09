import React, { useState, useEffect } from 'react';
import { Table, Input, Button, message, Card, Typography, Space, Popconfirm } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { apiClient } from '@/utils/apiClient';

const { Title } = Typography;

interface Department {
  name: string;
  count: number;
}

const DepartmentSettings: React.FC = () => {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [newDepartment, setNewDepartment] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [deletingName, setDeletingName] = useState('');

  const fetchDepartments = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<Department[]>('/api/departments');
      if (data) setDepartments(data);
    } catch (error) {
      console.error('Error fetching departments:', error);
      message.error('获取部门列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDepartments();
  }, []);

  const handleAddDepartment = async () => {
    if (!newDepartment.trim()) {
      message.error('部门名称不能为空');
      return;
    }

    setIsAdding(true);
    try {
      const data = await apiClient.post<{ message: string }>('/api/departments', { name: newDepartment });
      message.success(data?.message || '添加成功');
      setNewDepartment('');
      await fetchDepartments();
    } catch (error) {
      console.error('Error adding department:', error);
      message.error((error as Error).message);
    } finally {
      setIsAdding(false);
    }
  };

  const handleDeleteDepartment = async (name: string) => {
    setDeletingName(name);
    try {
      const data = await apiClient.delete<{ message?: string }>(`/api/departments/${encodeURIComponent(name)}`);
      message.success(data?.message || '删除成功');
      await fetchDepartments();
    } catch (error) {
      console.error('Error deleting department:', error);
      message.error((error as Error).message);
    } finally {
      setDeletingName('');
    }
  };

  const columns = [
    {
      title: '部门名称',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '员工人数',
      dataIndex: 'count',
      key: 'count',
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: Department) => (
        <Popconfirm
          title="确认删除该部门？"
          description={record.count > 0 ? '该部门下仍有员工，删除会失败' : '删除后不可恢复'}
          okText="删除"
          cancelText="取消"
          onConfirm={() => handleDeleteDepartment(record.name)}
        >
          <Button danger size="small" loading={deletingName === record.name}>
            删除
          </Button>
        </Popconfirm>
      ),
    }
  ];

  return (
    <div className="department-settings">
      <Title level={4}>部门设置</Title>

      <Card style={{ marginBottom: '24px', boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)' }}>
        <Space size="middle">
          <Input
            placeholder="输入部门名称"
            value={newDepartment}
            onChange={(e) => setNewDepartment(e.target.value)}
            style={{ width: 300 }}
          />
          <Button
            type="primary"
            onClick={handleAddDepartment}
            loading={isAdding}
            icon={<PlusOutlined />}
          >
            新增部门
          </Button>
        </Space>
      </Card>

      <Card style={{ boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)', borderRadius: '8px' }}>
        <Table
          columns={columns}
          dataSource={departments.map(dept => ({ ...dept, key: dept.name }))}
          loading={loading}
          pagination={{ pageSize: 10 }}
        />
      </Card>
    </div>
  );
};

export default DepartmentSettings;
