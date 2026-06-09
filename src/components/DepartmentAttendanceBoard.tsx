import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { Card, Col, Empty, Row, Spin, Tag, Typography } from 'antd';
import { apiClient } from '@/utils/apiClient';
import dayjs from 'dayjs';

const { Text, Title } = Typography;

export type DepartmentAttendanceItem = {
  department: string;
  attendanceRate: number;
  normal: number;
  total: number;
};

type DepartmentAttendanceBoardProps = {
  date?: string;
  refreshKey?: number;
  compact?: boolean;
};

const HEALTHY_GREEN = '#52c41a';
const WARNING_ORANGE = '#fa8c16';
const DANGER_RED = '#ff4d4f';
const MUTED_SLATE = '#cbd5e1';

const getRateThemeColor = (rate: number) => {
  if (rate >= 100) return HEALTHY_GREEN;
  if (rate >= 95) return '#95de64';
  if (rate >= 80) return WARNING_ORANGE;
  return DANGER_RED;
};

const buildDepartmentPieOption = (item: DepartmentAttendanceItem): EChartsOption => {
  const abnormal = Math.max(0, item.total - item.normal);
  const themeColor = getRateThemeColor(item.attendanceRate);
  const abnormalColor =
    item.attendanceRate >= 100 ? '#e6f7e6' : item.attendanceRate >= 95 ? '#fff7e6' : themeColor;

  return {
    animation: true,
    animationDurationUpdate: 900,
    animationEasingUpdate: 'cubicOut',
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(15, 23, 42, 0.92)',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 13 },
      formatter: () =>
        `${item.department} | 今日出勤率：${item.attendanceRate}%（${item.normal}人到岗 / ${item.total}人总数）`,
    },
    series: [
      {
        type: 'pie',
        radius: ['58%', '78%'],
        center: ['50%', '50%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 6,
          borderColor: '#fff',
          borderWidth: 2,
        },
        label: {
          show: true,
          position: 'center',
          formatter: `{rate|${item.attendanceRate}%}\n{name|${item.department}}`,
          rich: {
            rate: {
              fontSize: 22,
              fontWeight: 700,
              color: themeColor,
              lineHeight: 28,
            },
            name: {
              fontSize: 12,
              color: '#64748b',
              lineHeight: 18,
            },
          },
        },
        labelLine: { show: false },
        data: [
          {
            value: item.normal,
            name: '正常到岗',
            itemStyle: { color: themeColor },
          },
          {
            value: abnormal,
            name: '异常/未到岗',
            itemStyle: { color: abnormalColor },
          },
        ],
      },
    ],
  };
};

const DepartmentAttendanceBoard: React.FC<DepartmentAttendanceBoardProps> = ({
  date,
  refreshKey = 0,
  compact = false,
}) => {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<DepartmentAttendanceItem[]>([]);

  const queryDate = date || dayjs().format('YYYY-MM-DD');

  const loadDepartmentAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<DepartmentAttendanceItem[]>(
        `/api/dashboard/department-attendance?date=${encodeURIComponent(queryDate)}`,
      );
      setItems(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to load department attendance board:', error);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [queryDate]);

  useEffect(() => {
    void loadDepartmentAttendance();
  }, [loadDepartmentAttendance, refreshKey]);

  const averageRate = useMemo(() => {
    if (!items.length) return 0;
    const totalEmployees = items.reduce((sum, item) => sum + item.total, 0);
    const totalNormal = items.reduce((sum, item) => sum + item.normal, 0);
    return totalEmployees > 0 ? Math.round((totalNormal / totalEmployees) * 100) : 0;
  }, [items]);

  return (
    <Card
      variant="borderless"
      style={{
        marginBottom: compact ? 16 : 24,
        borderRadius: 16,
        background: 'linear-gradient(135deg, #f8fafc 0%, #ffffff 45%, #f0fdf4 100%)',
        boxShadow: '0 8px 32px rgba(15, 23, 42, 0.06)',
      }}
      styles={{ body: { padding: compact ? '16px 16px 8px' : '20px 24px 12px' } }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 16,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <Title level={5} style={{ margin: 0 }}>
            今日各部门考勤率全景看板
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            {queryDate} · 正常到岗人数 / 部门总人数
          </Text>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Tag color={getRateThemeColor(averageRate) === HEALTHY_GREEN ? 'success' : 'warning'}>
            全公司均值 {averageRate}%
          </Tag>
          <Tag color="success">100% 翡翠绿</Tag>
          <Tag color="warning">&lt;95% 警告橙</Tag>
          <Tag color="error">&lt;80% 危险红</Tag>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 48 }}>
          <Spin size="large" />
        </div>
      ) : items.length === 0 ? (
        <Empty description="今日无部门考勤数据（可能为休息日/节假日）" />
      ) : (
        <Row gutter={[16, 16]}>
          {items.map((item) => (
            <Col key={item.department} xs={24} sm={12} md={8} lg={6} xl={6}>
              <div
                style={{
                  borderRadius: 14,
                  padding: '8px 8px 0',
                  background: '#fff',
                  border: `1px solid ${getRateThemeColor(item.attendanceRate)}22`,
                  boxShadow: '0 4px 18px rgba(15, 23, 42, 0.04)',
                  transition: 'transform 0.25s ease, box-shadow 0.25s ease',
                }}
              >
                <ReactECharts
                  option={buildDepartmentPieOption(item)}
                  notMerge={false}
                  lazyUpdate={false}
                  style={{ height: compact ? 210 : 240, width: '100%' }}
                  opts={{ renderer: 'canvas' }}
                />
                <div style={{ textAlign: 'center', paddingBottom: 10 }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {item.normal} 人到岗 / {item.total} 人
                  </Text>
                </div>
              </div>
            </Col>
          ))}
        </Row>
      )}
    </Card>
  );
};

export default DepartmentAttendanceBoard;
