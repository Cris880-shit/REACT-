#!/usr/bin/env python3
"""Generate the full project report .docx for 企业考勤管理系统"""
import os
from docx import Document
from docx.shared import Pt, Inches, Cm, RGBColor, Emu
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.section import WD_ORIENT
from docx.oxml.ns import qn, nsdecls
from docx.oxml import parse_xml
from docx.oxml.shared import OxmlElement

BASE = r'C:\Users\Administrator\Desktop\REACT\my-react-app'
DIAGRAMS = os.path.join(BASE, 'docs', 'diagrams')
OUTPUT = os.path.join(BASE, 'docs', '项目报告-企业考勤管理系统.docx')

doc = Document()

# ===== Page setup =====
style = doc.styles['Normal']
font = style.font
font.name = '微软雅黑'
font.size = Pt(12)
style.element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
style.paragraph_format.space_after = Pt(6)
style.paragraph_format.line_spacing = 1.5

for section in doc.sections:
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.54)
    section.bottom_margin = Cm(2.54)
    section.left_margin = Cm(3.18)
    section.right_margin = Cm(3.18)

# ===== Heading styles =====
for i in range(1, 4):
    h = doc.styles[f'Heading {i}']
    h.font.name = '微软雅黑'
    h.element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    h.font.color.rgb = RGBColor(0, 0, 0)
    if i == 1:
        h.font.size = Pt(22)
        h.font.bold = True
        h.paragraph_format.space_before = Pt(24)
        h.paragraph_format.space_after = Pt(12)
    elif i == 2:
        h.font.size = Pt(16)
        h.font.bold = True
        h.paragraph_format.space_before = Pt(18)
        h.paragraph_format.space_after = Pt(8)
    else:
        h.font.size = Pt(14)
        h.font.bold = True
        h.paragraph_format.space_before = Pt(12)
        h.paragraph_format.space_after = Pt(6)

def add_paragraph(text, bold=False, size=12, align=None, font_name=None):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.font.size = Pt(size)
    run.bold = bold
    if font_name:
        run.font.name = font_name
    else:
        run.font.name = '微软雅黑'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    if align is not None:
        p.alignment = align
    return p

def add_table(headers, rows, col_widths=None):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = 'Table Grid'
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    # Header row
    for i, h in enumerate(headers):
        cell = table.rows[0].cells[i]
        cell.text = ''
        p = cell.paragraphs[0]
        run = p.add_run(h)
        run.font.size = Pt(10)
        run.font.bold = True
        run.font.name = '微软雅黑'
        run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
        run.font.color.rgb = RGBColor(255, 255, 255)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        shading = OxmlElement('w:shd')
        shading.set(qn('w:fill'), '1e40af')
        shading.set(qn('w:val'), 'clear')
        cell._element.get_or_add_tcPr().append(shading)
    # Data rows
    for r, row in enumerate(rows):
        for c, val in enumerate(row):
            cell = table.rows[r + 1].cells[c]
            cell.text = ''
            p = cell.paragraphs[0]
            run = p.add_run(str(val))
            run.font.size = Pt(9)
            run.font.name = '微软雅黑'
            run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
            if r % 2 == 1:
                shading = OxmlElement('w:shd')
                shading.set(qn('w:fill'), 'f0f9ff')
                shading.set(qn('w:val'), 'clear')
                cell._element.get_or_add_tcPr().append(shading)
    if col_widths:
        for i, w in enumerate(col_widths):
            for row in table.rows:
                row.cells[i].width = Cm(w)
    doc.add_paragraph()  # spacing
    return table

def add_image(img_name, caption, width_cm=15):
    img_path = os.path.join(DIAGRAMS, img_name)
    if os.path.exists(img_path):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run()
        run.add_picture(img_path, width=Cm(width_cm))
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = cap.add_run(caption)
        r.font.size = Pt(10)
        r.font.name = '微软雅黑'
        r._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
        r.font.color.rgb = RGBColor(100, 100, 100)
        r.italic = True
    else:
        add_paragraph(f'[图片缺失: {img_name}]', size=10)

# ===== Helper for setting CJK font on runs =====
def cjk_run(paragraph, text, size=12, bold=False):
    run = paragraph.add_run(text)
    run.font.size = Pt(size)
    run.font.name = '微软雅黑'
    run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    run.bold = bold
    return run

# ============================================================
# COVER PAGE
# ============================================================
for _ in range(6):
    doc.add_paragraph()

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('现代企业级考勤与行政综合效能管理系统')
r.font.size = Pt(28)
r.font.bold = True
r.font.name = '微软雅黑'
r._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
r.font.color.rgb = RGBColor(13, 148, 136)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('（企业考勤管理系统）')
r.font.size = Pt(22)
r.font.name = '微软雅黑'
r._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
r.font.color.rgb = RGBColor(71, 85, 105)

doc.add_paragraph()

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('项  目  报  告')
r.font.size = Pt(36)
r.font.bold = True
r.font.name = '微软雅黑'
r._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')

for _ in range(4):
    doc.add_paragraph()

info_lines = [
    ('课程/单位：', '[填写]'),
    ('日　　期：', '2026年6月2日'),
    ('小组成员：', '[填写]'),
]
for label, value in info_lines:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r1 = p.add_run(label)
    r1.font.size = Pt(14)
    r1.font.name = '微软雅黑'
    r1._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    r2 = p.add_run(value)
    r2.font.size = Pt(14)
    r2.font.name = '微软雅黑'
    r2._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    if value == '[填写]':
        r2.font.color.rgb = RGBColor(150, 150, 150)

# Page break after cover
doc.add_page_break()

# ===== Headers and Footers =====
for section in doc.sections:
    section.different_first_page_header_footer = True
    # Default header
    header = section.header
    header.is_linked_to_previous = False
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    hr = hp.add_run('企业考勤管理系统项目报告')
    hr.font.size = Pt(9)
    hr.font.name = '微软雅黑'
    hr._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    hr.font.color.rgb = RGBColor(128, 128, 128)
    # Footer with page number
    footer = section.footer
    footer.is_linked_to_previous = False
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fr = fp.add_run('第 ')
    fr.font.size = Pt(9)
    fr.font.name = '微软雅黑'
    fr._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    # Add PAGE field
    fldChar1 = OxmlElement('w:fldChar')
    fldChar1.set(qn('w:fldCharType'), 'begin')
    instrText1 = OxmlElement('w:instrText')
    instrText1.set(qn('xml:space'), 'preserve')
    instrText1.text = ' PAGE '
    fldChar2 = OxmlElement('w:fldChar')
    fldChar2.set(qn('w:fldCharType'), 'end')
    run_pg = fp.add_run()
    run_pg._r.append(fldChar1)
    run_pg._r.append(instrText1)
    run_pg._r.append(fldChar2)
    run_pg.font.size = Pt(9)
    fr2 = fp.add_run(' 页')
    fr2.font.size = Pt(9)

# ============================================================
# TABLE OF CONTENTS
# ============================================================
doc.add_heading('目  录', level=1)
p = doc.add_paragraph()
run = p.add_run('（请在 Word 中右键此处，选择"更新域"以生成目录）')
run.font.size = Pt(10)
run.font.color.rgb = RGBColor(150, 150, 150)
run.font.name = '微软雅黑'
run._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')

# TOC field
paragraph = doc.add_paragraph()
fldChar_begin = OxmlElement('w:fldChar')
fldChar_begin.set(qn('w:fldCharType'), 'begin')
instrText = OxmlElement('w:instrText')
instrText.set(qn('xml:space'), 'preserve')
instrText.text = ' TOC \\o "1-2" \\h \\z \\u '
fldChar_end = OxmlElement('w:fldChar')
fldChar_end.set(qn('w:fldCharType'), 'end')
paragraph._p.append(fldChar_begin)
paragraph._p.append(instrText)
paragraph._p.append(fldChar_end)

doc.add_page_break()

# ============================================================
# 第1章 项目概述
# ============================================================
doc.add_heading('第1章 项目概述', level=1)

doc.add_heading('1.1 背景与目标', level=2)
add_paragraph('本系统面向企业内部人事与行政场景，旨在整合考勤采集、异常处理、多类型审批、排班历法、薪资预估、行政公告与月度报表等完整业务链条。系统采用"React Web管理端 + 微信小程序 + Express单体API"的主联调架构，并额外提供Spring Cloud微服务集群作为架构演示。')
add_paragraph('管理端强调可视化运维与批量操作能力，为HR和行政管理人员提供仪表盘统计、部门出勤率看板、批量打卡/迟到/重置、统一审批中心等功能。员工端与微信小程序则侧重于低摩擦的日常打卡体验与自助申请流程，支持请假（含续假）、补卡、早退、加班、考勤申诉等多种申请类型。系统还集成了基于法定节假日的智能历法同步、满勤奖励阶梯规则和月度薪资预估等特色能力。')

doc.add_heading('1.2 系统定位', level=2)
add_paragraph('本系统为三端一体化企业考勤管理平台，覆盖以下三个客户端：')
add_paragraph('（1）React Web管理端（端口5173）：基于React 19 + TypeScript + Vite 8 + antd 6构建，提供管理员仪表盘、考勤管理、审批中心、员工/部门管理、排班设置、公告中心、系统设置等完整管理功能，以及员工个人中心、薪资看板等员工自助功能。', size=12)
add_paragraph('（2）微信小程序"考勤助手"：基于uni-app Vue3开发，通过WLAN局域网IP与后端通信，提供GPS打卡、消息中心、个人中心等Tab页面，以及管理员专属的控制台页面。', size=12)
add_paragraph('（3）微服务演示集群（可选）：基于Spring Boot + Nacos + Redis构建，包含user-service(:8081)、attendance-service(:8082)、salary-service(:8083)三个独立服务，用于演示服务注册发现、OpenFeign跨服务调用和Redis缓存。微服务集群与单体API并行存在，不替代主联调路径。', size=12)

doc.add_heading('1.3 主要用户角色', level=2)
add_paragraph('系统定义了两种角色，角色信息存储在employees表的role字段中，JWT Token Payload包含id、username、role三个字段：')
add_paragraph('（1）系统管理员（admin）：拥有全部管理权限，包括组织主数据维护、排班历法管理、考勤运营（查询/补卡/批量操作）、可视化仪表盘、审批处理、行政公告发布和月度报表导出。内置admin账号不参与考勤统计与批量运维。', size=12)
add_paragraph('（2）普通员工（employee）：可进行上下班打卡、查看个人月历、提交各类申请（请假/休假/补卡/早退/加班/申诉）、查看薪资预估和满勤奖励明细、接收审批结果通知和公告提醒。列表类接口SQL自动限制为本人数据，不可访问/admin/*管理接口。', size=12)

doc.add_page_break()

# ============================================================
# 第2章 需求分析
# ============================================================
doc.add_heading('第2章 需求分析', level=1)

doc.add_heading('2.1 功能需求矩阵', level=2)

doc.add_heading('2.1.1 Web管理端功能需求', level=3)
admin_reqs = [
    ['A-01', '仪表盘', 'Dashboard; /api/stats, /api/attendance', '统计卡片、状态饼图、异常列表、催办'],
    ['A-02', '部门出勤看板', 'DepartmentAttendanceBoard; GET /api/dashboard/department-attendance', '环形图；100%绿/<95%橙/<80%红'],
    ['A-03', '考勤管理', 'AttendanceManagement; /api/attendance*', '单日/近一周查询；看板与批量操作联动刷新'],
    ['A-04', '批量运维', 'POST /api/attendance/batch-action', 'checkIn全员正常；late全员迟到(09:15)；reset清空当日'],
    ['A-05', '审批中心', 'ApprovalManagement; /api/admin/approvals/pending', '五类待办统一处理；通过/拒绝后写入员工消息'],
    ['A-06', '请假审批', 'LeaveApproval', '兼容旧版请假列表'],
    ['A-07', '员工/部门管理', 'EmployeeList, DepartmentSettings', 'CRUD、搜索、头像上传'],
    ['A-08', '排班设置', 'ShiftSettings', '班次、节假日、员工班次分配'],
    ['A-09', '公告中心', 'NoticeCenter', '发布公告、历史查询、已读人数统计'],
    ['A-10', '月度导出', 'GET /api/admin/reports/export', 'Excel含扣款、满勤、请假列，24列月度结转表'],
    ['A-11', '系统设置', 'SystemSettings', '上下班时间配置；历法同步'],
]
add_table(['编号', '功能', '主要页面/接口', '验收要点'], admin_reqs, [1.5, 2.5, 6.5, 5.5])

doc.add_heading('2.1.2 Web员工端功能需求', level=3)
emp_reqs = [
    ['E-01', '上下班打卡', 'POST /api/attendance/clock-in-out', '结合班次宽限判定迟到/早退'],
    ['E-02', '申请请假', 'POST /api/applications/leave', '常规：今天起7天内；续假：锁定上次结束日'],
    ['E-03', '申请休假', 'POST /api/leaves/apply', '7个工作日提前规则；年假余额校验'],
    ['E-04', '补卡/早退/加班', '/api/requests/*, /api/employee/overtime', '进入待审批流程'],
    ['E-05', '考勤申诉', 'POST /api/applications/appeal', '仅异常状态可申诉；不自动创建占位考勤'],
    ['E-06', '个人月历', 'GET /api/attendance/calendar', '含请假覆盖、状态Badge'],
    ['E-07', '薪资看板', 'GET /api/payroll, dashboard-insights', '含满勤奖励、请假扣款明细'],
    ['E-08', '消息公告', '/api/messages, /api/notices/active', '未读提醒、已读标记'],
]
add_table(['编号', '功能', '主要接口', '验收要点'], emp_reqs, [1.5, 3, 6, 5.5])

doc.add_heading('2.1.3 微信小程序功能需求', level=3)
mp_reqs = [
    ['M-01', '登录', 'pages/login/login', '工号密码+可选微信code绑定'],
    ['M-02', '员工打卡', 'pages/index/index', 'GPS定位+POST /api/attendance/clockIn'],
    ['M-03', '消息', 'pages/message/message', 'GET /api/messages动态列表'],
    ['M-04', '个人中心', 'pages/profile/profile', '假期余额、历史月份薪资'],
    ['M-05', '管理控制台', 'pages/admin/index', '批量运维、审批、部门折叠面板、Tab角标'],
    ['M-06', '网络容错', 'utils/auth.js', '8s超时；失败Modal提示并重置loading'],
]
add_table(['编号', '功能', '页面', '验收要点'], mp_reqs, [1.5, 2.5, 6, 6])

doc.add_heading('2.2 非功能需求', level=2)
nfrs = [
    ['安全性', '写操作需JWT Token鉴权；管理接口额外需admin角色；apiClient统一401/403拦截'],
    ['一致性', '审批、补卡回写在db.transaction()事务中完成；审批幂等防重复操作'],
    ['可维护性', 'Web请求统一经apiClient.ts封装；小程序经auth.js；禁止直接使用fetch'],
    ['可观测性', '关键写操作写入audit_logs审计表；GET /api/health存活探测；后端console请求日志'],
    ['联调兼容', '小程序使用局域网WLAN IP连接后端；微信开发者工具需关闭域名校验'],
]
add_table(['类别', '要求'], nfrs, [3, 13])

doc.add_heading('2.3 用例简述', level=2)
add_paragraph('管理员用例：管理员通过Web端登录后，可查看仪表盘统计数据与部门出勤率看板，进行考勤记录查询与批量运维操作，处理员工的请假/补卡/申诉/早退/加班五类审批，维护员工与部门主数据，设置排班班次与节假日历法，发布行政公告并追踪已读情况，以及导出月度考勤结算Excel报表。', size=12)
add_paragraph('员工用例：员工通过Web端或微信小程序登录后，可进行上下班打卡并查看个人月历与近期考勤记录，提交请假（含续假）、休假、补卡、早退、加班、考勤申诉等各类申请，查看历史月份薪资预估与满勤奖励明细，接收审批结果通知和生效公告提醒。', size=12)
add_paragraph('小程序用户用例：员工通过微信小程序完成GPS定位打卡，查看动态消息列表与审批通知，在个人中心查阅假期余额与历史薪资。管理员可通过小程序管理控制台进行批量运维操作和审批处理。', size=12)

doc.add_page_break()

# ============================================================
# 第3章 系统架构设计
# ============================================================
doc.add_heading('第3章 系统架构设计', level=1)

doc.add_heading('3.1 总体架构说明', level=2)
add_paragraph('本系统的主联调路径为：React Web管理端（端口5173）与微信小程序（考勤助手）通过HTTP/JSON协议，携带JWT Bearer Token访问Express 5单体API服务（server.js，端口3001），API服务通过better-sqlite3同步驱动读写SQLite数据库文件company.db。')
add_paragraph('微服务路径为独立部署的Spring Cloud演示集群，使用Nacos作为注册中心，包含user-service(:8081)、attendance-service(:8082)、salary-service(:8083)三个独立微服务及Redis(:6379)缓存。微服务集群与单体API并行存在，数据不互通（各服务使用独立H2数据库），不替代主联调流量，仅用于演示服务注册发现、OpenFeign跨服务调用和Redis缓存模式。')

add_image('01-system-overview.png', '图3-1 系统总体架构图')
add_image('02-react-frontend-modules.png', '图3-2 React前端模块架构图')
add_image('03-monolith-api-domains.png', '图3-3 单体API业务域')
add_image('04-miniprogram-structure.png', '图3-4 微信小程序结构图')
add_image('05-core-business-flows.png', '图3-5 核心业务流程图')
add_image('06-microservices-and-deploy.png', '图3-6 微服务与部署架构图')

doc.add_heading('3.2 架构风格说明', level=2)
add_paragraph('本系统采用"单体优先（Monolith First）"的务实架构策略。单体API（server.js）承载全部业务逻辑，约80个API端点覆盖认证、考勤、审批、薪资、报表、公告、排班、消息、审计、系统配置十大业务域。SQLite作为文件级嵌入式数据库，零配置、免安装，非常适合课程演示与快速原型场景。')
add_paragraph('微服务集群采用虚线/并行方式存在：docker-compose.yml编排基础设施（Nacos + Redis），Spring Boot微服务通过OpenFeign实现跨服务调用（如补卡审批通过后触发薪资重算），演示了服务注册发现、声明式HTTP客户端和缓存策略。微服务的数据与单体完全独立，两者可各自运行互不干扰。')

doc.add_page_break()

# ============================================================
# 第4章 技术选型
# ============================================================
doc.add_heading('第4章 技术选型', level=1)

doc.add_heading('4.1 技术选型总览', level=2)
tech_rows = [
    ['React', '19.2', '前端框架', '最新主版本，支持并发特性与React Compiler'],
    ['TypeScript', '5.9', '前端语言', '类型安全，大型项目可维护性'],
    ['Vite', '8.0', '构建工具', '极速HMR，ESBuild预构建'],
    ['antd', '6.3', 'UI组件库', '企业级中后台组件，配套@ant-design/icons'],
    ['react-router-dom', '7.14', '路由', '声明式路由，支持RoleGuard守卫'],
    ['ECharts', '6.1', '图表', '部门出勤率环形图，echarts-for-react封装'],
    ['recharts', '3.8', '图表', 'Dashboard统计卡片辅助图表'],
    ['Express', '5.2', '后端框架', '轻量级，中间件生态丰富，CommonJS兼容'],
    ['better-sqlite3', '12.8', '数据库驱动', '同步API、零配置、高性能SQLite驱动'],
    ['jsonwebtoken', '9.0', '认证', 'JWT Bearer Token，7天有效期'],
    ['bcryptjs', '3.0', '密码哈希', '纯JS实现，跨平台无编译依赖'],
    ['exceljs', '4.4', '报表', '月度考勤Excel导出，条件着色/冻结表头'],
    ['dayjs', '1.11', '日期处理', '轻量级moment替代，考勤/薪资计算核心'],
    ['multer', '2.1', '文件上传', '员工头像上传uploads/avatars/'],
    ['uni-app', 'Vue3', '小程序框架', '跨端开发，一套代码多端运行'],
    ['Spring Boot', '3.x', '微服务框架', 'Java生态标准，独立部署'],
    ['Nacos', '2.3', '注册中心', '服务注册发现，Docker Compose部署'],
    ['OpenFeign', '—', '声明式HTTP', '微服务间调用，补卡审批to薪资重算'],
    ['Redis', '7-alpine', '缓存', '薪资数据缓存，TTL 24小时'],
    ['Docker Compose', '—', '容器编排', '一键启动微服务基础设施'],
    ['concurrently', '9.2', '开发工具', '并行启动Vite+Server.js'],
]
add_table(['选型', '版本', '类别', '选型理由'], tech_rows, [3.5, 2, 3, 7.5])

doc.add_heading('4.2 SQLite选型说明', level=2)
add_paragraph('SQLite被选为单体API的数据库引擎，基于以下考量：')
add_paragraph('（1）零配置与免安装：SQLite将整个数据库存储为单一磁盘文件（company.db），无需单独安装数据库服务器或配置连接池，对于课程演示和快速原型场景极为友好。', size=12)
add_paragraph('（2）同步API简化事务：better-sqlite3提供同步API，审批/补卡回写等需要事务保障的操作可直接在db.transaction()中完成，代码逻辑清晰易读。', size=12)
add_paragraph('（3）演进路径明确：系统已预留微服务集群（各服务使用独立H2数据库），未来若需迁移至生产环境的MySQL/PostgreSQL，只需将better-sqlite3替换为mysql2/pg驱动，调整少量SQL方言差异，架构和业务逻辑无需大改。', size=12)

doc.add_page_break()

# ============================================================
# 第5章 详细设计与实现要点
# ============================================================
doc.add_heading('第5章 详细设计与实现要点', level=1)

doc.add_heading('5.1 核心数据表摘要', level=2)
add_paragraph('系统数据库（company.db）包含18张核心表，按业务域分类如下：')
tables_summary = [
    ['employees', '员工主数据', 'id, name, department, role, base_salary, status, wx_openid, prior_work_years, gender'],
    ['attendance', '考勤记录', 'employee_id, date, clock_in, clock_out, status, status_in, status_out'],
    ['shifts / employee_shifts', '排班', '班次时间段+宽限分钟；员工与班次多对一绑定'],
    ['holidays / holiday_calendars', '历法', '手工节假日；timor.tech在线同步的法定工作日/节假日历法'],
    ['leave_requests', '请假', 'type(事假/病假/年假/孕假), start_date, end_date, status(pending/approved/rejected)'],
    ['correction_requests / attendance_appeals', '补卡/申诉', '员工发起补卡或异常申诉，审批通过后回写attendance'],
    ['early_leave_requests / overtime_requests', '早退/加班', '早退因果前置审批；加班flex(调休)/cash(加班费)'],
    ['payroll_snapshots', '薪资快照', 'employee_id+month唯一，含各项扣款与满勤奖励'],
    ['leave_balances', '调休余额', 'employee_id+year+leave_type，存调休小时数'],
    ['notices / notice_reads', '公告', '管理员发布公告；员工已读追踪'],
    ['employee_messages', '员工消息', '审批结果推送、催办提醒'],
    ['audit_logs', '审计日志', 'operator, action, created_at, details(JSON)'],
    ['system_settings', '系统配置', 'key-value存储上下班时间、扣款参数、满勤规则'],
]
add_table(['表名', '用途', '关键字段'], tables_summary, [4, 3, 9])

doc.add_heading('5.2 鉴权机制', level=2)
add_paragraph('系统采用JWT（JSON Web Token）进行无状态认证。登录接口（POST /api/login和POST /api/mp/login）验证用户名密码后签发Token，有效期7天，Payload包含id、username、role三个字段。')
add_paragraph('后端定义了两个核心中间件：authenticateToken验证Token有效性（无Token返回401，无效Token返回403），requireAdmin校验角色为admin（非admin返回403）。管理端路由同时挂载两个中间件实现双重校验。')
add_paragraph('前端侧：Web端apiClient.ts从localStorage读取Token自动注入Authorization请求头，401/403响应自动清除Token并派发auth-expired事件触发全局登出。小程序端auth.js同样自动携带Token，超时设置为8000ms，兼容微信对HTTP 4xx清空响应body的限制。')

doc.add_heading('5.3 关键接口举例', level=2)
api_examples = [
    ['登录', 'POST /api/login', '{"username":"admin","password":"123456"}', 'JWT Token + 用户信息'],
    ['打卡', 'POST /api/attendance/clock-in-out', '{"type":"in"}', '考勤状态（正常/迟到/早退/免卡）'],
    ['请假申请', 'POST /api/applications/leave', '{"employeeId":1,"leaveType":"事假","startTime":"...","endTime":"...","reason":"..."}', 'leave_requests INSERT status=pending'],
    ['审批', 'POST /api/applications/:kind/:id/handle', '{"action":"approve"}', '事务更新 + 员工消息通知'],
    ['薪资查询', 'GET /api/payroll?month=2026-06', '—', '各项扣款+满勤奖励+预计收入'],
    ['月结导出', 'GET /api/admin/reports/export?month=2026-06', '—', 'ExcelJS 24列月度结转表'],
    ['健康检查', 'GET /api/health', '—', '{"success":true,"code":200}'],
]
add_table(['功能', '接口', '请求示例', '响应说明'], api_examples, [2, 6, 5, 3])

doc.add_heading('5.4 小程序网络配置注意', level=2)
add_paragraph('（1）config.js中的API_BASE_URL必须设置为开发机WLAN IPv4地址（如http://10.254.231.102:3001），严禁使用localhost或127.0.0.1。', size=12)
add_paragraph('（2）微信开发者工具 → 详情 → 本地设置 → 勾选"不校验合法域名、web-view（业务域名）、TLS版本以及HTTPS证书"。', size=12)
add_paragraph('（3）每次修改utils/config.js后，必须在HBuilderX中重新编译项目并重新运行到微信开发者工具，否则配置不生效。', size=12)
add_paragraph('（4）手机或模拟器必须与开发PC处于同一WiFi网络，且后端防火墙允许3001端口入站。', size=12)

doc.add_page_break()

# ============================================================
# 第6章 部署与运行说明
# ============================================================
doc.add_heading('第6章 部署与运行说明', level=1)

doc.add_heading('6.1 环境要求', level=2)
add_paragraph('Node.js 18+（推荐Node.js 20 LTS）；npm（随Node.js安装）；Git（可选，用于版本管理）；HBuilderX（仅小程序开发需要）；微信开发者工具（仅小程序调试需要）；Docker Desktop（仅运行微服务时需要）。')

doc.add_heading('6.2 单体联调步骤', level=2)
add_paragraph('步骤1：安装依赖。在项目根目录执行npm install，安装React前端、Express后端及所有共享依赖。', size=12)
add_paragraph('步骤2：启动后端。执行npm run server或node server.js，Express 5监听3001端口，SQLite company.db首次运行时自动建表并初始化种子数据（admin、王五、钱七、孙八等演示账号及默认考勤规则参数）。', size=12)
add_paragraph('步骤3：启动前端+后端。执行npm run dev（concurrently并行启动Vite :5173 + server.js :3001），或在两个终端分别执行npm run dev（仅Vite）和npm run server（仅后端）。浏览器访问http://localhost:5173。', size=12)
add_paragraph('步骤4：验证后端存活。curl http://localhost:3001/api/health，预期返回{"success": true, "code": 200, "data": {"service": "attendance-api"}}。', size=12)
add_paragraph('步骤5：使用演示账号登录。', size=12)

demo_accounts = [
    ['admin / 管理员', '123456', 'admin', 'Web管理端全部功能'],
    ['王五', '123456', 'employee', '正常打卡，Web/小程序员工端'],
    ['钱七', '123456', 'employee', '休假中（免打卡，ON_LEAVE状态）'],
    ['孙八', '123456', 'employee', '产假中（免打卡，PREGNANT状态）'],
]
add_table(['账号', '密码', '角色', '说明'], demo_accounts, [3, 2, 2.5, 8.5])

doc.add_heading('6.3 微信小程序配置', level=2)
add_paragraph('（1）编辑考勤助手/utils/config.js，将API_BASE_URL设为本机WLAN IPv4地址（使用ipconfig查询无线局域网适配器IPv4地址，如http://10.254.231.102:3001）。', size=12)
add_paragraph('（2）使用HBuilderX导入考勤助手/目录，运行到微信开发者工具。', size=12)
add_paragraph('（3）在微信开发者工具中，详情 → 本地设置 → 勾选"不校验合法域名"。', size=12)
add_paragraph('（4）每次修改config或代码后，必须在HBuilderX中重新编译。', size=12)

doc.add_heading('6.4 微服务可选部署', level=2)
add_paragraph('微服务集群可通过Docker Compose一键启动基础设施：')
add_paragraph('docker compose up -d redis nacos           # 启动Redis(:6379) + Nacos(:8848)', size=12)
add_paragraph('cd microservices && mvn clean package -DskipTests   # 编译JAR包', size=12)
add_paragraph('依次启动三个服务：java -jar user-service/target/user-service-1.0.0.jar（:8081）、java -jar attendance-service/target/attendance-service-1.0.0.jar（:8082）、java -jar salary-service/target/salary-service-1.0.0.jar（:8083）。Nacos控制台地址：http://localhost:8848/nacos。', size=12)

doc.add_heading('6.5 Windows端口占用处理', level=2)
add_paragraph('若3001端口被占用，执行 netstat -ano | findstr :3001 查找占用进程PID，然后 taskkill /PID <PID> /F 终止该进程后重新启动。端口3001在server.js源码中定义，可修改PORT常量换用其他端口。')

doc.add_heading('6.6 生产注意事项', level=2)
add_paragraph('（1）JWT密钥：server.js中jwtSecret常量当前为硬编码值"your-secret-key-change-in-production"，生产环境必须替换为环境变量注入的强随机密钥。', size=12)
add_paragraph('（2）密码哈希：当前演示数据密码明文存储（默认123456）。代码中已引入bcryptjs，生产部署时应启用密码哈希存储与验证。', size=12)
add_paragraph('（3）HTTPS：生产环境应通过Nginx反向代理或Node.js内置HTTPS模块启用TLS加密传输。', size=12)
add_paragraph('（4）数据库：SQLite适合单机演示，生产环境应迁移至MySQL/PostgreSQL并配置主从或集群高可用。', size=12)

doc.add_page_break()

# ============================================================
# 第7章 项目分工
# ============================================================
doc.add_heading('第7章 项目分工', level=1)

add_paragraph('以下为建议分工模板，各小组可根据实际情况进行调整替换。标注"示例，请小组替换"。', size=11)

team_rows = [
    ['成员A', '需求分析、文档编写', '需求规格说明书、本报告第2章需求分析'],
    ['成员B', 'React管理端开发', 'Dashboard仪表盘、AttendanceManagement考勤管理、ApprovalManagement审批中心'],
    ['成员C', 'React员工端 + apiClient', 'EmployeeDashboard个人中心、apiClient.ts统一HTTP封装、接口联调'],
    ['成员D', 'server.js后端开发', 'Express 5 API服务（约80个端点）、SQLite数据库设计、审批事务逻辑'],
    ['成员E', '微信小程序开发', '考勤助手uni-app项目、GPS打卡、登录绑定、管理控制台'],
    ['成员F', '架构图、微服务演示', '6张系统架构图、docker-compose.yml编排、Spring Cloud微服务集群'],
]
add_table(['成员', '负责模块', '主要产出'], team_rows, [2, 6, 8])

add_paragraph('协作方式建议：使用Git进行版本管理，各成员在功能分支上开发，通过Pull Request合并到主分支。前后端通过约定的RESTful API接口文档（见附录A）进行并行开发与联调。联调顺序：先启动后端并验证API端点，再启动前端联调Web端功能，最后配置小程序网络联调。', size=12)

doc.add_page_break()

# ============================================================
# 第8章 测试与验收
# ============================================================
doc.add_heading('第8章 测试与验收', level=1)

doc.add_heading('8.1 主流程验收清单', level=2)
test_items = [
    ['打卡功能', '正常上班打卡（09:00前）', '状态显示"正常"'],
    ['打卡功能', '迟到打卡（09:15）', '状态显示"迟到"'],
    ['打卡功能', '休假员工（钱七/孙八）打卡', '提示"免打卡"，不写入考勤记录'],
    ['请假审批', '员工提交请假申请（员工端）', '管理员审批中心可见待办'],
    ['请假审批', '管理员审批通过', '员工收到消息通知；考勤日历显示"已准假"'],
    ['请假审批', '管理员审批拒绝', '员工收到拒绝通知'],
    ['请假审批', '员工提交续假申请', '起始日锁定为上次请假结束日'],
    ['批量运维', '一键打卡（checkIn）', '全员生成正常考勤记录'],
    ['批量运维', '一键迟到（late）', '全员clock_in=09:15，状态"迟到"；部门看板变色'],
    ['批量运维', '一键重置（reset）', '当日全部考勤记录被删除'],
    ['月度导出', '导出本月Excel报表', '24列月度结转表，含扣款/满勤列，条件着色'],
    ['公告功能', '管理员发布公告', '员工端EmployeeNoticeLayer显示生效公告'],
]
add_table(['功能域', '测试场景', '验收标准'], test_items, [2.5, 7, 6.5])

doc.add_heading('8.2 已知限制', level=2)
add_paragraph('（1）演示环境密码明文存储于SQLite数据库（默认123456），不适合生产环境直接使用。bcryptjs已引入项目，升级需修改登录验证逻辑和种子数据初始化代码。', size=12)
add_paragraph('（2）SQLite为单机文件数据库，不支持并发写入锁和主从复制，适合单用户或少量并发场景。高并发生产环境应迁移至MySQL/PostgreSQL。', size=12)
add_paragraph('（3）Web端apiClient.ts基址硬编码为http://localhost:3001，部署到其他主机时需修改或改为环境变量。', size=12)
add_paragraph('（4）JWT密钥在server.js源码中硬编码，生产环境必须替换为环境变量注入。', size=12)
add_paragraph('（5）小程序管理端审批与Web端共用API，部分接口（如batch-action）的action参数在单体（late）与微服务（absent）中存在行为差异。', size=12)

doc.add_page_break()

# ============================================================
# 第9章 总结与展望
# ============================================================
doc.add_heading('第9章 总结与展望', level=1)

doc.add_heading('9.1 成果总结', level=2)
add_paragraph('本项目成功构建了一套完整的三端企业考勤管理系统，覆盖了从员工打卡、多类型申请、审批流转、薪资计算、月度报表到行政公告的完整业务闭环。系统采用React 19 + TypeScript + Express 5 + SQLite的技术栈，Web端实现管理端（10个功能模块）和员工端（8个功能模块），微信小程序实现3个Tab页面+管理控制台，单体API提供约80个RESTful端点。')
add_paragraph('系统特色包括：基于法定节假日的智能历法同步（timor.tech在线接口）、满勤奖励阶梯规则（200元基础+每月+20元，上限300元）、部门出勤率ECharts环形图看板（100%绿/<95%橙/<80%红三级预警）、支持续假逻辑的请假申请、以及统一的五类审批待办中心。')

doc.add_heading('9.2 后续改进方向', level=2)
add_paragraph('（1）安全加固：启用bcryptjs密码哈希存储，JWT密钥从环境变量读取，添加请求频率限制（rate-limiting）和CSRF防护。', size=12)
add_paragraph('（2）数据库升级：从SQLite迁移至MySQL/PostgreSQL，配置主从复制或集群高可用方案，引入连接池管理。', size=12)
add_paragraph('（3）统一网关：部署Nginx或Spring Cloud Gateway作为统一入口，实现路由转发、负载均衡、HTTPS终结和请求限流。', size=12)
add_paragraph('（4）监控体系：参考docs/监控方案.md，集成Prometheus + Grafana进行指标采集与可视化告警，扩展audit_logs的事件覆盖范围。', size=12)
add_paragraph('（5）CI/CD流水线：配置GitHub Actions或Jenkins实现自动化构建、测试与部署。', size=12)
add_paragraph('（6）微服务演进：将单体API中的审批、薪资、考勤等核心域逐步拆分为独立微服务，复用已有的Spring Cloud基础设施。', size=12)

doc.add_page_break()

# ============================================================
# 附录A API速查
# ============================================================
doc.add_heading('附录A  API速查表', level=1)

api_ref = [
    ['认证', 'POST /api/login', 'Web端登录，返回JWT Token+用户信息'],
    ['认证', 'POST /api/mp/login', '小程序登录，仅employee，admin返回403'],
    ['员工/部门', 'GET/POST/PUT/DELETE /api/employees', '员工CRUD，含头像上传(multer)'],
    ['员工/部门', 'GET/POST /api/departments', '部门列表与新增'],
    ['考勤', 'GET /api/attendance', '按日/部门/近一周查询考勤记录'],
    ['考勤', 'POST /api/attendance/clock-in-out', 'Web端上下班打卡'],
    ['考勤', 'POST /api/attendance/clockIn', '小程序打卡'],
    ['考勤', 'POST /api/attendance/batch-action', '批量运维：checkIn/late/reset'],
    ['看板', 'GET /api/dashboard/department-attendance', '部门出勤率环形图数据'],
    ['看板', 'GET /api/attendance/today-summary', '今日打卡概览'],
    ['申请', 'POST /api/applications/leave', '请假申请（常规+续假）'],
    ['申请', 'POST /api/applications/appeal', '考勤申诉'],
    ['申请', 'POST /api/employee/overtime', '加班申请（flex/cash）'],
    ['审批', 'GET /api/admin/approvals/pending', '五类待办统一查询'],
    ['审批', 'POST /api/applications/:kind/:id/handle', '审批操作：approve/reject'],
    ['薪资', 'GET /api/payroll', '历史月份薪资快照'],
    ['薪资', 'GET /api/employee/dashboard-insights', '当月薪资拆解+弹性时间+纪念日'],
    ['消息/公告', 'GET /api/messages', '员工消息列表'],
    ['消息/公告', 'GET/POST /api/admin/notices', '公告管理'],
    ['报表', 'GET /api/admin/reports/export', '月度Excel导出(ExcelJS)'],
    ['健康检查', 'GET /api/health', '存活探测'],
]
add_table(['业务域', '接口', '说明'], api_ref, [2, 8, 6])

doc.add_page_break()

# ============================================================
# 附录B 项目目录结构
# ============================================================
doc.add_heading('附录B  项目目录结构树', level=1)

add_paragraph('以下为my-react-app项目根目录的主要结构（仅列出核心文件与目录）：', size=12)

dir_structure = [
    ['server.js', '单体API服务（约5800行，~80个端点）'],
    ['company.db', 'SQLite数据库文件（含18张业务表）'],
    ['package.json', '项目配置与依赖声明'],
    ['docker-compose.yml', '微服务基础设施编排（Redis+Nacos+3服务）'],
    ['src/', 'React Web前端源码'],
    ['src/App.tsx', '路由定义、角色守卫、菜单、登录弹窗'],
    ['src/components/', '页面组件（Dashboard, AttendanceManagement等16个组件）'],
    ['src/utils/apiClient.ts', 'Web端统一HTTP封装（JWT/401/blob）'],
    ['考勤助手/', 'uni-app微信小程序项目'],
    ['考勤助手/pages.json', '小程序页面配置（5页面+3TabBar）'],
    ['考勤助手/utils/auth.js', '小程序HTTP封装（8s超时）'],
    ['考勤助手/utils/config.js', 'API_BASE_URL（须为WLAN IPv4）'],
    ['microservices/', 'Spring Cloud微服务集群'],
    ['lib/holidayCalendar.js', '法定节假日历法同步模块'],
    ['docs/', '工程技术文档目录'],
    ['docs/需求规格说明书.md', '功能矩阵、角色权限、业务规则'],
    ['docs/技术架构设计.md', '三端架构、鉴权、网络规范'],
    ['docs/详细设计.md', '数据库Schema、接口、薪资计算'],
    ['docs/微服务API.md', '微服务Swagger、Feign、Redis'],
    ['docs/监控方案.md', '审计、健康检查、异常诊断'],
]
add_table(['路径', '说明'], dir_structure, [7, 9])

# ===== Save =====
doc.save(OUTPUT)
print(f'Report saved to: {OUTPUT}')
print(f'File size: {os.path.getsize(OUTPUT)} bytes')
