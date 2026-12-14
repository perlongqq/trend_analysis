# 药品检验实验室数据趋势分析系统

## 系统简介

药品检验实验室数据趋势分析系统是一个基于 Web 的实验室数据管理平台，支持检验数据录入、趋势分析图表展示、OOS/OOT 预警、检验报告管理等功能。
本系统用cursor生成静态页面后，全程用opencode编写，模型为DeepSeek V4。
## 技术栈

|组件|技术|
|-|-|
|前端框架|Vue 3 (Composition API)|
|构建工具|Vite 5|
|路由|Vue Router 4|
|后端|Node.js + Express|
|数据库|MySQL 8.0+|
|数据库驱动|mysql2|
|文件上传|multer|
|Excel 导入|xlsx|

\---

## 环境要求

|依赖|版本要求|说明|
|-|-|-|
|Linux 操作系统|CentOS 7+ / Ubuntu 18.04+|本文以 CentOS 7 / Ubuntu 22.04 为例|
|Node.js|>= 18.x|推荐 v20 LTS|
|npm|>= 9.x|随 Node.js 一起安装|
|MySQL|>= 8.0|需要支持 utf8mb4|
|Docker|可选|如果使用 Docker 部署 MySQL|

\---

## 快速部署（全新 Linux 系统）

以下步骤从零开始，在全新的 Linux 服务器上部署本系统。

### 第一步：连接服务器

```bash
# 使用 SSH 连接你的服务器（将 IP 替换为你的服务器地址）
ssh root@你的服务器IP
```

### 第二步：安装 Node.js

```bash
# ----- CentOS / RHEL / Rocky Linux -----
# 安装 Node.js 20 LTS
curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
yum install -y nodejs

# 验证安装
node -v   # 应显示 v20.x.x
npm -v    # 应显示 10.x.x
```

```bash
# ----- Ubuntu / Debian -----
# 安装 Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs

# 验证安装
node -v   # 应显示 v20.x.x
npm -v    # 应显示 10.x.x
```

### 第三步：安装 MySQL

**方式一：直接安装 MySQL（推荐）**

```bash
# ----- CentOS / RHEL / Rocky Linux -----
# 安装 MySQL 8.0
yum install -y https://dev.mysql.com/get/mysql80-community-release-el7-7.noarch.rpm
yum install -y mysql-community-server

# 启动 MySQL
systemctl start mysqld
systemctl enable mysqld

# 获取临时 root 密码
grep 'temporary password' /var/log/mysqld.log

# 运行安全配置（会要求修改 root 密码）
mysql_secure_installation
```

```bash
# ----- Ubuntu 22.04 -----
# 安装 MySQL 8.0
apt update
apt install -y mysql-server

# 启动 MySQL
systemctl start mysql
systemctl enable mysql

# 运行安全配置
mysql_secure_installation
```

**方式二：使用 Docker 安装 MySQL（可选）**

```bash
# 安装 Docker
curl -fsSL https://get.docker.com | bash
systemctl start docker
systemctl enable docker

# 启动 MySQL 容器
docker run -d \\
  --name mysql \\
  -e MYSQL_ROOT_PASSWORD=你的密码 \\
  -e MYSQL_DATABASE=lab_trend \\
  -p 3306:3306 \\
  mysql:8.0
```

### 第四步：创建数据库和用户

```bash
# 登录 MySQL（使用安装时设置的 root 密码）
mysql -u root -p
docker exec -it mysql mysql -uroot -p -e "USE mysql; GRANT ALL PRIVILEGES ON *.* TO 'root'@'%' WITH GRANT OPTION; FLUSH PRIVILEGES;"
```

在 MySQL 命令行中依次执行：

```sql
-- 创建数据库（如果使用 Docker 方式已自动创建，则跳过）
CREATE DATABASE IF NOT EXISTS lab_trend CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 查看已创建的数据库
SHOW DATABASES;

-- 退出
EXIT
```

### 第五步：获取项目代码

```bash
# 创建项目目录
mkdir -p /home/web/html
cd /home/web/html

# 如果项目已通过其他方式上传到服务器，直接解压或复制到 /home/web/html/lab_trend
# 例如使用 scp 上传：
# scp -r lab_trend.zip root@你的服务器IP:/home/web/html/

# 如果从 git 仓库克隆（请替换为你的仓库地址）：
# git clone https://github.com/你的仓库/lab_trend.git

# 进入项目目录
cd /home/web/html/lab_trend
```

# 将start.sh和mysql-ip.sh脚本中的PROJECT_DIR="/home/web/html/trend_analysis"替换为程序所在的目录
运行mysql-ip.sh可以查看mysql容器的ip地址
### 第六步：初始化数据库

系统提供两种初始化方式，任选其一即可。

**方式一：通过浏览器自动初始化（推荐）**

1. 确保后端服务已启动（见第十步）
2. 在浏览器中访问 `http://服务器IP:5173/init`
3. 按向导依次完成：数据库连接设置 → 测试连接 → 开始初始化
4. 系统自动创建所有数据表（用户表、药品表、检验项目表、检验数据表（含取样日期、报告日期、包装规格、代表数量、上市许可持有人等列）、人员表、报告表、分类表、数据导入表、预警规则表、预警事件表、登录日志表、质量标准表等），并在表为空时插入默认数据（管理员账号 admin/admin123、6 个默认分类、5 条默认预警规则）
5. 初始化完成后前往登录页登录

**方式二：手动导入 SQL**

```bash
# 登录 MySQL
mysql -u root -p
```

在 MySQL 命令行中依次执行：

```sql
USE lab_trend;

-- 用户表
CREATE TABLE IF NOT EXISTS users (
  id int NOT NULL AUTO_INCREMENT,
  username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  password varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  real_name varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  role varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT '普通用户',
  created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 药品（品种）表
CREATE TABLE IF NOT EXISTS drugs (
  id int NOT NULL AUTO_INCREMENT,
  name varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  category varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  type varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  approval_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  spec varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  manufacturer varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 检验项目表
CREATE TABLE IF NOT EXISTS test_items (
  id int NOT NULL AUTO_INCREMENT,
  name varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  drug_id int DEFAULT NULL,
  unit varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  lower_limit varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  upper_limit varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 检验数据表
CREATE TABLE IF NOT EXISTS test_data (
  id int NOT NULL AUTO_INCREMENT,
  drug_id int DEFAULT NULL,
  test_item_id int DEFAULT NULL,
  batch_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  report_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  production_date date DEFAULT NULL,
  test_date date DEFAULT NULL,
  sampling_date date DEFAULT NULL,
  report_date date DEFAULT NULL,
  packaging_spec varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  representative_quantity varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  manufacturer varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  result text COLLATE utf8mb4_unicode_ci,
  deviation varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  tester varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  instrument varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  status varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
  oot tinyint(1) DEFAULT 0,
  PRIMARY KEY (id),
  KEY drug_id (drug_id),
  KEY test_item_id (test_item_id),
  CONSTRAINT test_data_ibfk_1 FOREIGN KEY (drug_id) REFERENCES drugs (id),
  CONSTRAINT test_data_ibfk_2 FOREIGN KEY (test_item_id) REFERENCES test_items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 人员表
CREATE TABLE IF NOT EXISTS personnel (
  id int NOT NULL AUTO_INCREMENT,
  name varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  department varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  position varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  phone varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  email varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  role varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT '普通用户',
  status tinyint DEFAULT '1',
  preferences TEXT COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  avatar varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  entry_date date DEFAULT NULL,
  created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 检验报告表
CREATE TABLE IF NOT EXISTS reports (
  id int NOT NULL AUTO_INCREMENT,
  drug_id int DEFAULT NULL,
  test_item_id int DEFAULT NULL,
  batch_number varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  original_name varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  file_size int DEFAULT '0',
  created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 分类表
CREATE TABLE IF NOT EXISTS categories (
  id int NOT NULL AUTO_INCREMENT,
  name varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 导入记录表
CREATE TABLE IF NOT EXISTS data_imports (
  id int NOT NULL AUTO_INCREMENT,
  filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  total_rows int DEFAULT '0',
  batch_count int DEFAULT '0',
  created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 预警规则表
CREATE TABLE IF NOT EXISTS alert_rules (
  id int NOT NULL AUTO_INCREMENT,
  name varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  description text COLLATE utf8mb4_unicode_ci,
  enabled tinyint DEFAULT '1',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 预警事件表
CREATE TABLE IF NOT EXISTS alert_events (
  id int NOT NULL AUTO_INCREMENT,
  rule_id int DEFAULT NULL,
  title varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  description text COLLATE utf8mb4_unicode_ci,
  alert_type varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  status varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT 'pending',
  PRIMARY KEY (id),
  KEY rule_id (rule_id),
  CONSTRAINT alert_events_ibfk_1 FOREIGN KEY (rule_id) REFERENCES alert_rules (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 登录日志表
CREATE TABLE IF NOT EXISTS login_logs (
  id int NOT NULL AUTO_INCREMENT,
  username varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  login_time timestamp DEFAULT CURRENT_TIMESTAMP,
  ip_address varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  success tinyint(1) DEFAULT '0',
  fail_reason varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (id),
  KEY username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 质量标准表
CREATE TABLE IF NOT EXISTS quality_standards (
  id int NOT NULL AUTO_INCREMENT,
  drug_id int NOT NULL,
  content text COLLATE utf8mb4_unicode_ci,
  updated_at timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY drug_id (drug_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 质量标准文件表
CREATE TABLE IF NOT EXISTS quality_standard_files (
  id int NOT NULL AUTO_INCREMENT,
  drug_id int NOT NULL,
  filename varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  original_name varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  file_size int DEFAULT '0',
  created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY drug_id (drug_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 插入默认管理员账号（用户名: admin, 密码: admin123）
INSERT IGNORE INTO users (username, password, real_name, role) VALUES ('admin', '$2b$10$JQASA/zIM2/JR1k1ETXvGOYtYeoz1nqb8zebFym2R2hVERQDKTHwG', '系统管理员', 'admin');

-- 插入默认人员记录
INSERT IGNORE INTO personnel (name, username, department, position, role, status) VALUES ('系统管理员', 'admin', '管理部', '系统管理员', 'admin', 1);

-- 插入默认分类
INSERT IGNORE INTO categories (name) VALUES ('化学药品'), ('中成药'), ('原料'), ('辅料'), ('中药材'), ('中药饮片');

-- 插入默认预警规则
INSERT IGNORE INTO alert_rules (name, description, enabled) VALUES
('含量测定结果超出标准范围', '当含量测定结果超出标准上下限时，自动标记为OOS并通知质量负责人', 1),
('连续3批趋势偏离（Westgard规则）', '当同一品种同一项目连续3批数据呈单调上升或下降趋势时触发OOT预警', 1),
('RSD超过预设阈值', '当平行样相对标准偏差超过预设阈值时触发预警', 1),
('仪器校准到期提醒', '当检验仪器校准/检定证书即将到期时发送提醒通知', 1),
('标准物质有效期监控', '当标准物质、对照品有效期即将到期时发送提醒', 0);

EXIT
```



> \*\*注意：\*\* 密码使用 bcrypt 存储，手动插入时需要填入有效的 bcrypt 哈希值。推荐使用方式一（浏览器初始化）自动完成，或启动后端后调用 `POST /api/init-database` 接口。

### 第八步：安装项目依赖

```bash
# 安装前端依赖（在项目根目录）
cd /home/web/html/lab_trend
npm install

# 安装后端依赖
cd /home/web/html/lab_trend/server
npm install
```

### 第九步：配置数据库连接

```bash
# 查看 MySQL 的 IP 地址
# 如果 MySQL 直接安装在宿主机上，IP 为 127.0.0.1
# 如果 MySQL 在 Docker 容器中，使用以下命令获取 IP：
docker inspect mysql --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
# 或者通过运行mysql-ip脚本查看
./mysql-ip.sh
```

编辑数据库配置文件：

```bash
# 编辑 server/db.config.json 文件
nano /home/web/html/lab_trend/server/db.config.json
```

修改为：

```javascript
{
  "host": "改成mysqlip地址",
  "user": "root",
  "password": "你的密码",
  "database": "lab_trend",
  "port": 3306,
  "charset": "UTF8MB4_UNICODE_CI",
  "waitForConnections": true,
  "connectionLimit": 10
}
```

修改后按 `Ctrl+X`，然后 `Y`，然后 `Enter` 保存退出。

编辑vite.config.js文件：

```bash
nano vite.config.js
```
修改为：
```javascript
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  root: '.',
  build: {
    outDir: 'dist'
  },
  server: {
    fs: {
      deny: ['.git']
    },
    allowedHosts: ['你的域名，如果是Ip访问的话直接删除此行'],
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true
      }
    }
  }
})
```


### 第十步：启动系统

**方式一：使用启动脚本**

```bash
# 方式一：使用启动脚本（适用于 Docker MySQL）
cd /home/web/html/lab_trend
bash start.sh
```

**方式二：手动启动**

```bash
# 启动后端 API 服务
cd /home/web/html/lab_trend/server
nohup node server.js > /tmp/api.log 2>\&1 \&

# 等待 2 秒后验证后端是否启动成功
sleep 2
curl -s http://127.0.0.1:3001/api/stats
# 如果返回 JSON 数据（如 {"success":true,...}），说明后端启动成功

# 启动前端开发服务器
cd /home/web/html/lab_trend
nohup npx vite --host 0.0.0.0 --port 5173 > /tmp/vite.log 2>\&1 \&

# 等待 3 秒后验证前端是否启动成功
sleep 3
curl -s http://127.0.0.1:5173/ > /dev/null \&\& echo "前端启动成功"
```

### 第十一步：访问系统

```bash
# 获取服务器 IP 地址
ip addr show | grep -o '192\\.168\\.\[0-9.]\*' | head -1
# 或者
curl -s ifconfig.me
```

在浏览器中访问：`http://服务器IP:5173`

**默认登录账号：**

* 用户名：`admin`
* 密码：`admin123`

\---

## 生产环境部署（使用 nginx 反向代理）

### 构建前端

```bash
# 在项目根目录执行
cd /home/web/html/lab_trend
npm run build
```

构建完成后，生成的文件在 `dist/` 目录中。

### 配置 nginx

```bash
# 安装 nginx
# CentOS: yum install -y nginx
# Ubuntu: apt install -y nginx

# 创建 nginx 配置文件
nano /etc/nginx/conf.d/trend-analysis.conf
```

写入以下配置：

```nginx
server {
    listen 80;
    server_name 你的域名或IP;

    # 前端静态文件
    root /home/web/html/lab_trend/dist;
    index index.html;

    # 前端路由（支持 Vue Router 的 history 模式）
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API 反向代理到后端
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 上传文件访问
    location /uploads/ {
        alias /home/web/html/lab_trend/uploads/;
    }
}
```

```bash
# 检查配置是否正确
nginx -t

# 重启 nginx
systemctl restart nginx
```

### 使用 PM2 管理后端进程（推荐）

```bash
# 安装 PM2
npm install -g pm2

# 启动后端
cd /home/web/html/lab_trend/server
pm2 start server.js --name trend-api

# 设置开机自启
pm2 startup
pm2 save

# 查看状态
pm2 status
pm2 logs trend-api
```

\---

## 系统维护

### 查看日志

```bash
# 后端日志
tail -f /tmp/api.log

# 前端日志
tail -f /tmp/vite.log

# PM2 日志（如果使用 PM2）
pm2 logs trend-api
```

### 重启服务

```bash
# 重启后端
fuser -k 3001/tcp 2>/dev/null
cd /home/web/html/lab_trend/server \&\& nohup node server.js > /tmp/api.log 2>\&1 \&

# 重启前端
fuser -k 5173/tcp 2>/dev/null
cd /home/web/html/lab_trend \&\& nohup npx vite --host 0.0.0.0 --port 5173 > /tmp/vite.log 2>\&1 \&

# PM2 方式
pm2 restart trend-api
```

### 备份数据库

```bash
mysqldump -u root -p lab_trend > backup_$(date +%Y%m%d).sql
```

### 恢复数据库

```bash
mysql -u root -p lab_trend < backup_20250101.sql
```

\---

## 常见问题

### 1\. 后端启动失败

**现象：** `curl http://127.0.0.1:3001/api/stats` 无返回或返回错误

**排查步骤：**

```bash
# 查看后端日志
cat /tmp/api.log

# 检查端口是否被占用
lsof -i :3001

# 检查 MySQL 连接
mysql -u root -p -h 127.0.0.1 -e "SELECT 1"
```

### 2\. 前端页面白屏或无法访问

**现象：** 浏览器访问 `http://IP:5173` 显示空白

**排查步骤：**

```bash
# 查看前端日志
cat /tmp/vite.log

# 检查端口是否被占用
lsof -i :5173
```

### 3\. 数据库连接失败

**错误信息：** `ER_ACCESS_DENIED_ERROR` 或 `connect ECONNREFUSED`

**解决方法：**

```bash
# 确认 MySQL 正在运行
systemctl status mysqld   # 或 systemctl status mysql

# 确认 MySQL 连接信息正确
mysql -u root -p -h 127.0.0.1 -P 3306

# 检查 server.js 中的数据库配置是否正确
```

### 4\. 上传文件大小限制

如果需要导入较大的 Excel 文件，修改 `server/server.js` 中的 multer 配置：

```javascript
// 找到 app.use(express.json()) 这行，在下面添加
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
```

\---

## 目录结构说明

```
lab_trend/
├── index.html              # HTML 入口
├── vite.config.js          # Vite 配置
├── package.json            # 前端依赖
├── start.sh                # 启动脚本（Docker MySQL 环境）
├── version.txt             # 版本号
├── dist/                   # 构建后的前端文件（生产环境）
├── uploads/
│   ├── data/               # Excel 导入临时文件
│   └── reports/            # PDF 报告文件
├── server/
│   ├── package.json        # 后端依赖
│   ├── server.js           # 后端 API 服务（含数据库初始化逻辑）
│   ├── db.config.json      # 数据库连接配置
│   └── config.json         # 系统设置（OOT规则、时区等）
├── src/
│   ├── main.js             # Vue 入口
│   ├── App.vue             # 根组件
│   ├── theme.js            # 主题系统（7 套主题）
│   ├── role.js             # 角色权限定义
│   ├── router/index.js     # 路由配置
│   ├── utils/
│   │   ├── api.js          # API 请求封装（含 JWT 鉴权）
│   │   └── useTimezone.js  # 时区格式化工具
│   ├── components/
│   │   ├── Sidebar.vue     # 侧边栏导航
│   │   └── TopBar.vue      # 顶部导航栏
│   └── views/
│       ├── Login.vue       # 登录页
│       ├── Dashboard.vue   # 数据趋势分析首页
│       ├── TrendDetail.vue # 趋势分析详情页（SVG 图表）
│       ├── Drugs.vue       # 品种管理
│       ├── TestItems.vue   # 检验项目管理
│       ├── DataManagement.vue # 检验数据管理（导入/导出/手动录入）
│       ├── Reports.vue     # 检验报告管理
│       ├── Personnel.vue   # 人员管理
│       ├── Alert.vue       # OOS/OOT 预警管理
│       ├── QualityStandard.vue # 质量标准文件管理
│       ├── Settings.vue    # 系统设置
│       └── DatabaseInit.vue  # 数据库初始化向导
└── legacy/                 # 旧版静态页面（已废弃）
```

\---

## 默认账号

|用户名|密码|角色|说明|
|-|-|-|-|
|admin|admin123|管理员|系统管理员，拥有全部权限|



\---

## API 接口概览

### 认证与系统
|方法|路径|说明|
|-|-|-|
|GET|/api/captcha|获取登录图形验证码（一次性，5 分钟有效）|
|POST|/api/login|用户登录（需携带 captchaId 与 captchaCode）|
|GET|/api/auth/check|验证登录状态|
|GET|/api/db-init-status|查询数据库初始化状态|
|GET|/api/db-config|获取数据库连接配置|
|POST|/api/db-config|保存数据库连接配置|
|POST|/api/db-test-connection|测试数据库连接|
|POST|/api/init-database|初始化数据库（创建表、插入默认数据）|

### 检验数据
|方法|路径|说明|
|-|-|-|
|GET|/api/stats|首页统计概览|
|GET|/api/test-data|趋势分析数据列表|
|GET|/api/test-data/manage|数据管理列表（支持品种、项目、年份筛选）|
|GET|/api/test-data/batch|按品种+批号获取该批次全部检验项目数据|
|GET|/api/test-data/ledger|按品种获取检验台账（多批次全项目，支持年份筛选）|
|POST|/api/test-data|新增检验数据|
|PUT|/api/test-data/:id|修改检验数据|
|DELETE|/api/test-data/:id|删除检验数据|
|POST|/api/test-data/validate|批量校验数据状态（合格/不合格/OOT）|
|GET|/api/test-data/export|按品种导出 Excel（支持年份筛选，按报告日期正序）|
|GET|/api/analysis|趋势分析详情（含统计、控制限）|
|GET|/api/trend/:drugId/:testItemId|最近 20 批趋势数据|

### 数据导入
|方法|路径|说明|
|-|-|-|
|POST|/api/data/import|Excel 导入检验数据（支持标准范围行）|
|GET|/api/data/imports|导入历史记录|
|DELETE|/api/data/imports|清除导入历史|

### 药品（品种）
|方法|路径|说明|
|-|-|-|
|GET|/api/drugs|药品列表|
|POST|/api/drugs|新增药品|
|PUT|/api/drugs/:id|修改药品|
|DELETE|/api/drugs/:id|删除药品|
|GET|/api/drugs/export|导出药品 Excel|
|POST|/api/drugs/import|Excel 导入药品|
|GET|/api/drug-categories|药品分类列表|

### 检验项目
|方法|路径|说明|
|-|-|-|
|GET|/api/test-items|检验项目列表（支持按品种筛选）|
|POST|/api/test-items|新增检验项目|
|PUT|/api/test-items/:id|修改检验项目|
|DELETE|/api/test-items/:id|删除检验项目|

### 人员管理
|方法|路径|说明|
|-|-|-|
|GET|/api/personnel|人员列表|
|POST|/api/personnel|新增人员|
|PUT|/api/personnel/:id|修改人员|
|DELETE|/api/personnel/:id|删除人员|

### 检验报告
|方法|路径|说明|
|-|-|-|
|GET|/api/reports|报告列表（支持按品种、批号筛选）|
|POST|/api/reports/upload|上传报告（PDF/Word）|
|DELETE|/api/reports/:id|删除报告|

### 质量标准
|方法|路径|说明|
|-|-|-|
|GET|/api/quality-standard/:drugId|获取质量标准文本及文件列表|
|PUT|/api/quality-standard/:drugId|保存质量标准文本|
|POST|/api/quality-standard/:drugId/upload|上传质量标准文件|
|DELETE|/api/quality-standard/files/:fileId|删除质量标准文件|
|GET|/api/quality-standard/:drugId/preview/:fileId|预览 .docx 转 HTML|

### 预警管理
|方法|路径|说明|
|-|-|-|
|GET|/api/alert/rules|预警规则列表|
|POST|/api/alert/rules|新增预警规则|
|PUT|/api/alert/rules/:id|修改预警规则|
|DELETE|/api/alert/rules/:id|删除预警规则|
|GET|/api/alert/events|预警事件列表|
|PUT|/api/alert/events/:id|更新预警事件状态|

### 系统设置
|方法|路径|说明|
|-|-|-|
|GET|/api/settings|获取系统设置（OOT规则、预警参数、时区等）|
|PUT|/api/settings|保存系统设置|



