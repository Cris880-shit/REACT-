import React, { useEffect, useMemo, useState } from 'react';
import './App.css';
import { BrowserRouter as Router, Routes, Route, Link, useNavigate, Navigate, useLocation } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import EmployeeList from './components/EmployeeList';
import DepartmentSettings from './components/DepartmentSettings';
import AttendanceManagement from './components/AttendanceManagement';
import LeaveApproval from './components/LeaveApproval';
import ApprovalManagement from './components/ApprovalManagement';
import EmployeeDashboard from './components/EmployeeDashboard';
import SystemSettings from './components/SystemSettings';
import ShiftSettings from './components/ShiftSettings';
import NoticeCenter from './components/NoticeCenter';
import EmployeeNoticeLayer from './components/EmployeeNoticeLayer';
import { apiClient } from '@/utils/apiClient';
import { Layout, Menu, Space, Avatar, Button, Badge, ConfigProvider, theme, Modal, Input, Typography, App as AntdApp } from 'antd';
import {
  DashboardOutlined, UserOutlined, AppstoreOutlined, ClockCircleOutlined,
  LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined, SettingOutlined,
  ScheduleOutlined, AuditOutlined, NotificationOutlined, TeamOutlined,
} from '@ant-design/icons';

const { Header: HeaderComponent, Sider, Content } = Layout;
const { Text } = Typography;

type Role = 'admin' | 'employee';

type UserInfo = {
  id: number;
  name?: string;
  username?: string;
  role: Role;
  department?: string;
  position?: string;
};

const DEFAULT_SUPER_ADMIN_NAMES = new Set(['admin']);

const isDefaultSuperAdmin = (user: UserInfo): boolean => {
  const displayName = (user.name || user.username || '').trim();
  const lower = displayName.toLowerCase();
  if (DEFAULT_SUPER_ADMIN_NAMES.has(lower)) return true;
  if (user.id === 1 && (displayName === '管理员' || lower === 'admin')) return true;
  return false;
};

const APP_TITLE = '企业考勤管理系统';

const formatHeaderUserLabel = (user: UserInfo | null | undefined): string => {
  const resolved = user ?? readUser();
  if (!resolved?.role) return '系统用户';
  const displayName = (resolved.name || resolved.username || '').trim();
  if (resolved.role === 'employee') return displayName || '系统用户';
  if (resolved.role === 'admin') {
    if (isDefaultSuperAdmin(resolved)) return '管理员';
    if (displayName) return `${displayName} (管理员)`;
    return '管理员';
  }
  return displayName || '系统用户';
};

type MenuItemConfig = {
  key: string;
  label: string;
  path: string;
  icon: React.ReactNode;
  roles: Role[];
};

const readUser = (): UserInfo | null => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

const menuItems: MenuItemConfig[] = [
  { key: '/dashboard', label: '仪表盘', path: '/dashboard', icon: <DashboardOutlined />, roles: ['admin'] },
  { key: '/employee-dashboard', label: '个人中心', path: '/employee-dashboard', icon: <DashboardOutlined />, roles: ['employee'] },
  { key: '/employees', label: '员工管理', path: '/employees', icon: <TeamOutlined />, roles: ['admin'] },
  { key: '/departments', label: '部门设置', path: '/departments', icon: <AppstoreOutlined />, roles: ['admin'] },
  { key: '/attendance', label: '考勤管理', path: '/attendance', icon: <ClockCircleOutlined />, roles: ['admin'] },
  { key: '/leave-approval', label: '请假审批', path: '/leave-approval', icon: <ScheduleOutlined />, roles: ['admin'] },
  { key: '/approval-management', label: '审批中心', path: '/approval-management', icon: <AuditOutlined />, roles: ['admin'] },
  { key: '/shift-settings', label: '排班设置', path: '/shift-settings', icon: <ClockCircleOutlined />, roles: ['admin'] },
  { key: '/notice-center', label: '公告中心', path: '/notice-center', icon: <NotificationOutlined />, roles: ['admin'] },
  { key: '/settings', label: '系统设置', path: '/settings', icon: <SettingOutlined />, roles: ['admin'] },
];

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const RoleGuard: React.FC<{ children: React.ReactNode; allow: Role[] }> = ({ children, allow }) => {
  const user = readUser();
  if (!user?.role) return <Navigate to="/login" replace />;
  if (!allow.includes(user.role)) {
    return <Navigate to={user.role === 'employee' ? '/employee-dashboard' : '/dashboard'} replace />;
  }
  return <>{children}</>;
};

/* ====== Ant Design Theme Tokens ====== */
const themeTokens = {
  token: {
    colorPrimary: '#0d9488',
    colorInfo: '#0d9488',
    colorSuccess: '#10b981',
    colorWarning: '#f59e0b',
    colorError: '#ef4444',
    colorTextBase: '#1e293b',
    colorBgBase: '#ffffff',
    borderRadius: 6,
    borderRadiusLG: 8,
    fontFamily: "'Noto Sans SC', 'PingFang SC', -apple-system, BlinkMacSystemFont, sans-serif",
    fontSize: 14,
    colorBorder: '#e2e8f0',
    colorBorderSecondary: '#f1f5f9',
    controlHeight: 36,
    lineHeight: 1.6,
    wireframe: false,
  },
  components: {
    Menu: {
      darkItemBg: 'transparent',
      darkSubMenuItemBg: 'transparent',
      darkItemSelectedBg: 'rgba(13, 148, 136, 0.15)',
      darkItemSelectedColor: '#5eead4',
      darkItemColor: '#94a3b8',
      darkItemHoverColor: '#e2e8f0',
      itemBorderRadius: 6,
      itemMarginInline: 8,
      itemHeight: 44,
    },
    Layout: {
      siderBg: '#0f172a',
      headerBg: '#ffffff',
      bodyBg: '#f6f8fa',
    },
    Card: {
      borderRadiusLG: 8,
      paddingLG: 24,
    },
    Table: {
      headerBg: '#f8fafc',
      headerColor: '#475569',
      rowHoverBg: '#f0fdfa',
      borderColor: '#f1f5f9',
    },
    Button: {
      borderRadius: 6,
      controlHeight: 36,
      primaryShadow: '0 1px 2px rgba(13, 148, 136, 0.2)',
    },
    Tag: {
      borderRadiusSM: 4,
    },
    Modal: {
      borderRadiusLG: 12,
      titleFontSize: 18,
    },
  },
};

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(!!localStorage.getItem('token'));
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [loginError, setLoginError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserInfo | null>(readUser());
  const [pendingApprovalCount, setPendingApprovalCount] = useState(0);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const currentRole: Role | null = currentUser?.role || readUser()?.role || null;
  const filteredMenu = useMemo(() => menuItems.filter((item) => currentRole && item.roles.includes(currentRole)), [currentRole]);
  const headerDisplayName = useMemo(() => formatHeaderUserLabel(currentUser), [currentUser]);

  useEffect(() => {
    document.title = APP_TITLE;
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const user = readUser();
    setIsLoggedIn(!!token);
    setCurrentUser(user);

    if ((location.pathname === '/' || location.pathname === '/login') && user?.role) {
      navigate(user.role === 'employee' ? '/employee-dashboard' : '/dashboard', { replace: true });
    }
    if (user?.role === 'employee' && ['/dashboard', '/employees', '/departments', '/attendance', '/leave-approval', '/approval-management', '/shift-settings', '/settings'].includes(location.pathname)) {
      navigate('/employee-dashboard', { replace: true });
    }
    if (user?.role === 'admin' && location.pathname === '/employee-dashboard') {
      navigate('/dashboard', { replace: true });
    }
    if ((location.pathname === '/login' || location.pathname === '/') && !token) {
      setShowLoginModal(true);
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const onAuthExpired = () => {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      setIsLoggedIn(false);
      setCurrentUser(null);
      setPendingApprovalCount(0);
      setShowLoginModal(true);
      navigate('/login', { replace: true });
    };
    window.addEventListener('auth-expired', onAuthExpired);
    return () => window.removeEventListener('auth-expired', onAuthExpired);
  }, [navigate]);

  const refreshPendingApprovalCount = async () => {
    const user = readUser();
    if (!user?.role || user.role !== 'admin' || !localStorage.getItem('token')) {
      setPendingApprovalCount(0);
      return;
    }
    try {
      const data = await apiClient.get<{ pendingCount?: number }>('/api/admin/approvals/pending-count', { silent: true });
      setPendingApprovalCount(Math.max(0, Number(data?.pendingCount) || 0));
    } catch { setPendingApprovalCount(0); }
  };

  useEffect(() => {
    if (!isLoggedIn || currentRole !== 'admin') { setPendingApprovalCount(0); return; }
    void refreshPendingApprovalCount();
    const timer = window.setInterval(() => void refreshPendingApprovalCount(), 15000);
    const onPendingChanged = () => void refreshPendingApprovalCount();
    window.addEventListener('admin-pending-approvals-changed', onPendingChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('admin-pending-approvals-changed', onPendingChanged);
    };
  }, [isLoggedIn, currentRole, location.pathname]);

  const handleLogin = async (username: string, password: string) => {
    setLoginSubmitting(true);
    try {
      const data = await apiClient.post<{ success: boolean; token: string; user: UserInfo; error?: string }>(
        '/api/login', { username, password }, { silent: true },
      );
      if (data?.success) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        setCurrentUser(data.user);
        setIsLoggedIn(true);
        setShowLoginModal(false);
        setLoginError('');
        setLoginUsername('');
        setLoginPassword('');
        setSuccessMessage('登录成功');
        setTimeout(() => setSuccessMessage(''), 3000);
        navigate(data.user?.role === 'employee' ? '/employee-dashboard' : '/dashboard', { replace: true });
        if (data.user?.role === 'admin') void refreshPendingApprovalCount();
      }
    } catch (error: any) {
      setLoginError(error?.message || '登录失败');
      setTimeout(() => setLoginError(''), 3000);
    } finally { setLoginSubmitting(false); }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setIsLoggedIn(false);
    setCurrentUser(null);
    setPendingApprovalCount(0);
    setSuccessMessage('登出成功');
    setTimeout(() => setSuccessMessage(''), 3000);
    navigate('/login', { replace: true });
  };

  /* ====== Sidebar logo area ====== */
  const sidebarLogo = (
    <div className="app-sidebar-logo">
      {collapsed ? (
        <span className="app-sidebar-logo-icon">企</span>
      ) : (
        <span className="app-sidebar-logo-text">
          {currentRole === 'employee' ? '个人中心' : APP_TITLE}
        </span>
      )}
    </div>
  );

  return (
    <AntdApp>
      <ConfigProvider theme={themeTokens}>
        <Layout className="app-layout" style={{ height: '100vh', overflow: 'hidden' }}>
          {/* ====== Sidebar ====== */}
          <Sider
            width={240}
            collapsedWidth={72}
            collapsed={collapsed}
            className="app-sider"
            style={{ background: '#0f172a' }}
          >
            {sidebarLogo}
            <Menu
              mode="inline"
              theme="dark"
              selectedKeys={[location.pathname]}
              className="app-sider-menu"
              style={{ background: 'transparent', borderRight: 0 }}
              items={filteredMenu.map((item) => {
                const isApprovalCenter = item.key === '/approval-management';
                const showDot = isApprovalCenter && pendingApprovalCount > 0;
                const linkLabel = (
                  <Link to={item.path} className="app-sider-menu-link">
                    {item.label}
                    {showDot && !collapsed ? (
                      <Badge dot offset={[4, 0]} style={{ marginLeft: 6 }}>
                        <span style={{ display: 'inline-block', width: 1, height: 1 }} />
                      </Badge>
                    ) : null}
                  </Link>
                );
                const menuIcon = showDot ? (
                  <span className="app-sider-menu-icon-wrap">
                    {item.icon}
                    <span className="app-sider-menu-icon-dot" />
                  </span>
                ) : item.icon;
                return { key: item.key, icon: menuIcon, label: linkLabel };
              })}
            />
            <div className="app-sider-collapse-btn">
              <Button
                type="text"
                icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                onClick={() => setCollapsed(!collapsed)}
                style={{ color: '#64748b', fontSize: 16 }}
              />
            </div>
          </Sider>

          {/* ====== Main Area ====== */}
          <Layout style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', width: 0 }}>
            <HeaderComponent className="app-header">
              <div className="app-header-right">
                {isLoggedIn ? (
                  <Space size={12} align="center">
                    <Avatar
                      size={32}
                      icon={<UserOutlined />}
                      style={{ backgroundColor: '#0d9488' }}
                    />
                    <span className="app-header-user-name">{headerDisplayName}</span>
                    <Button
                      type="text"
                      icon={<LogoutOutlined />}
                      onClick={handleLogout}
                      style={{ color: '#94a3b8' }}
                    >
                      登出
                    </Button>
                  </Space>
                ) : (
                  <Button type="primary" onClick={() => setShowLoginModal(true)}>登录</Button>
                )}
              </div>
            </HeaderComponent>

            <Content className="app-content">
              {currentRole === 'employee' && <EmployeeNoticeLayer />}
              <Routes>
                <Route path="/login" element={<div style={{ textAlign: 'center', padding: 48, color: 'var(--color-text-secondary)' }}>请在弹窗中登录后继续操作</div>} />
                <Route path="/dashboard" element={<ProtectedRoute><RoleGuard allow={['admin']}><Dashboard /></RoleGuard></ProtectedRoute>} />
                <Route path="/employee-dashboard" element={<ProtectedRoute><RoleGuard allow={['employee']}><EmployeeDashboard /></RoleGuard></ProtectedRoute>} />
                <Route path="/employees" element={<ProtectedRoute><RoleGuard allow={['admin']}><EmployeeList /></RoleGuard></ProtectedRoute>} />
                <Route path="/departments" element={<ProtectedRoute><RoleGuard allow={['admin']}><DepartmentSettings /></RoleGuard></ProtectedRoute>} />
                <Route path="/attendance" element={<ProtectedRoute><RoleGuard allow={['admin']}><AttendanceManagement /></RoleGuard></ProtectedRoute>} />
                <Route path="/leave-approval" element={<ProtectedRoute><RoleGuard allow={['admin']}><LeaveApproval /></RoleGuard></ProtectedRoute>} />
                <Route path="/approval-management" element={<ProtectedRoute><RoleGuard allow={['admin']}><ApprovalManagement /></RoleGuard></ProtectedRoute>} />
                <Route path="/shift-settings" element={<ProtectedRoute><RoleGuard allow={['admin']}><ShiftSettings /></RoleGuard></ProtectedRoute>} />
                <Route path="/notice-center" element={<ProtectedRoute><RoleGuard allow={['admin']}><NoticeCenter /></RoleGuard></ProtectedRoute>} />
                <Route path="/settings" element={<ProtectedRoute><RoleGuard allow={['admin']}><SystemSettings /></RoleGuard></ProtectedRoute>} />
                <Route path="*" element={<Navigate to={currentRole === 'employee' ? '/employee-dashboard' : '/dashboard'} replace />} />
              </Routes>
            </Content>
          </Layout>
        </Layout>

        {/* ====== Login Modal ====== */}
        <Modal
          title="管理员登录"
          open={showLoginModal}
          onCancel={() => setShowLoginModal(false)}
          footer={null}
          width={420}
          centered
          destroyOnHidden
        >
          <div style={{ padding: '8px 0' }}>
            {loginError && (
              <div style={{ padding: '10px 14px', borderRadius: 6, background: 'var(--color-danger-bg)', color: 'var(--color-danger)', marginBottom: 20, fontSize: 13, border: '1px solid #fecaca' }}>
                {loginError}
              </div>
            )}
            <form
              onSubmit={(e) => { e.preventDefault(); handleLogin(loginUsername, loginPassword); }}
              style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              <div>
                <label style={{ display: 'block', marginBottom: 6, fontWeight: 500, color: 'var(--color-text)', fontSize: 13 }}>用户名</label>
                <Input
                  size="large"
                  placeholder="请输入用户名"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: 6, fontWeight: 500, color: 'var(--color-text)', fontSize: 13 }}>密码</label>
                <Input.Password
                  size="large"
                  placeholder="请输入密码"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                />
              </div>
              <Space style={{ justifyContent: 'flex-end', marginTop: 4 }}>
                <Button onClick={() => setShowLoginModal(false)}>取消</Button>
                <Button type="primary" htmlType="submit" loading={loginSubmitting}>登录</Button>
              </Space>
            </form>
          </div>
        </Modal>

        {successMessage && <div className="toast success">{successMessage}</div>}
      </ConfigProvider>
    </AntdApp>
  );
}

function AppWithRouter() {
  return (
    <Router>
      <App />
    </Router>
  );
}

export default AppWithRouter;
