import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Modal, Space, Typography } from 'antd';
import { SoundOutlined } from '@ant-design/icons';
import { apiClient } from '@/utils/apiClient';

const { Paragraph, Text } = Typography;

type NoticeItem = {
  id: number;
  title: string;
  content: string;
  effective_date: string;
  is_read: number;
};

type ActiveNoticesResponse = {
  notices: NoticeItem[];
  unread: NoticeItem[];
};

const EmployeeNoticeLayer: React.FC = () => {
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [unread, setUnread] = useState<NoticeItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [currentNotice, setCurrentNotice] = useState<NoticeItem | null>(null);

  const loadNotices = async () => {
    try {
      const data = await apiClient.get<ActiveNoticesResponse>('/api/notices/active');
      if (data) {
        setNotices(data.notices || []);
        setUnread(data.unread || []);
        if (data.unread?.length) {
          setCurrentNotice(data.unread[0]);
          setModalOpen(true);
        }
      }
    } catch {
      // 静默失败，不影响主流程
    }
  };

  useEffect(() => {
    const token = localStorage.getItem('token');
    const user = localStorage.getItem('user');
    if (!token || !user) return;
    try {
      const parsed = JSON.parse(user);
      if (parsed.role === 'employee') loadNotices();
    } catch {
      // ignore
    }
  }, []);

  const scrollText = useMemo(
    () => unread.map((n) => `【${n.title}】${n.content}`).join('  ·  '),
    [unread],
  );

  const markRead = async (noticeId: number) => {
    await apiClient.post(`/api/notices/${noticeId}/read`);
    const nextUnread = unread.filter((n) => n.id !== noticeId);
    setUnread(nextUnread);
    setNotices((prev) =>
      prev.map((n) => (n.id === noticeId ? { ...n, is_read: 1 } : n)),
    );
    if (nextUnread.length > 0) {
      setCurrentNotice(nextUnread[0]);
    } else {
      setModalOpen(false);
      setCurrentNotice(null);
    }
  };

  if (!notices.length && !unread.length) return null;

  return (
    <>
      {unread.length > 0 && (
        <Alert
          type="info"
          showIcon
          icon={<SoundOutlined />}
          style={{ marginBottom: 16, borderRadius: 8 }}
          message={
            <div className="notice-marquee-wrap">
              <div className="notice-marquee">{scrollText || '您有新的公告，请查看'}</div>
            </div>
          }
        />
      )}

      <Modal
        open={modalOpen && !!currentNotice}
        title={currentNotice?.title}
        onCancel={() => setModalOpen(false)}
        footer={
          <Space>
            <Button onClick={() => setModalOpen(false)}>稍后查看</Button>
            <Button
              type="primary"
              onClick={() => currentNotice && markRead(currentNotice.id)}
            >
              已读
            </Button>
          </Space>
        }
      >
        <Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 8 }}>
          {currentNotice?.content}
        </Paragraph>
        <Text type="secondary">生效日期：{currentNotice?.effective_date}</Text>
        {unread.length > 1 && (
          <Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
            还有 {unread.length - 1} 条未读公告
          </Paragraph>
        )}
      </Modal>

      <style>{`
        .notice-marquee-wrap {
          overflow: hidden;
          white-space: nowrap;
        }
        .notice-marquee {
          display: inline-block;
          padding-left: 100%;
          animation: notice-scroll 28s linear infinite;
        }
        @keyframes notice-scroll {
          0% { transform: translateX(0); }
          100% { transform: translateX(-100%); }
        }
      `}</style>
    </>
  );
};

export default EmployeeNoticeLayer;
