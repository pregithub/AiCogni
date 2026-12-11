# AiCogni Cloudflare Workers 后端

## 快速开始

### 1. 安装依赖
```bash
cd workers
npm install
```

### 2. 创建 D1 数据库
```bash
npx wrangler d1 create aicogni
# 输出会显示 database_id，复制到 wrangler.toml
```

### 3. 更新 wrangler.toml
将上一步获得的 database_id 填入 wrangler.toml：
```toml
[[d1_databases]]
binding = "DB"
database_name = "aicogni"
database_id = "你的-database-id"
```

### 4. 初始化数据库表
```bash
# 本地测试
npx wrangler d1 execute aicogni --local --file=./schema.sql

# 远程部署
npx wrangler d1 execute aicogni --remote --file=./schema.sql
```

### 5. 本地开发
```bash
npm run dev
```

### 6. 部署到 Cloudflare
```bash
npm run deploy
```

## API 路由

### 认证
- `POST /api/auth/register` - 注册（第一个注册的用户自动成为 admin）
- `POST /api/auth/login` - 登录
- `POST /api/auth/logout` - 登出
- `GET /api/auth/me` - 获取当前用户信息

### 管理后台（需 admin 权限）
- `GET /api/admin/stats` - 统计数据
- `GET /api/admin/users` - 用户列表
- `GET /api/admin/submissions` - 所有提交（含提示词内容）
- `DELETE /api/admin/users/{id}` - 删除用户

### 项目
- `POST /api/projects` - 创建项目
- `GET /api/projects/{id}` - 获取项目及所有阶段
- `PUT /api/projects/{id}/submissions/{stage}/draft` - 保存草稿
- `POST /api/projects/{id}/submissions/{stage}/submit` - 提交

### 表单
- `GET /api/forms/{stage}/schema` - 获取表单结构
- `GET /api/forms/stages` - 获取所有阶段

## 页面路由
- `/login` - 登录页
- `/register` - 注册页
- `/admin` - 管理员后台（查看所有提示词）

## 管理员功能
1. 访问 `/admin` 页面
2. 可查看所有用户的提交记录
3. 可查看每次提交的提示词内容
4. 可管理系统用户
