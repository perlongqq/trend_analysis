#!/bin/bash
# 自动检测 MySQL Docker 容器 IP，修改 server.js，启动前后端服务

set -e

PROJECT_DIR="/home/web/html/trend_analysis"
SERVER_FILE="$PROJECT_DIR/server/server.js"

echo "=== 1. 检测 MySQL 容器 IP ==="
MYSQL_IP=$(docker inspect mysql --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' 2>/dev/null || echo "")

if [ -z "$MYSQL_IP" ]; then
  echo "错误: 找不到 MySQL 容器，请确认 Docker 已启动且容器名为 mysql"
  exit 1
fi

echo "MySQL IP: $MYSQL_IP"

echo ""
echo "=== 2. 更新 server.js 中的 MySQL 连接地址 ==="
if [ -f "$SERVER_FILE" ]; then
  sed -i "s/host: '172\.[0-9]*\.[0-9]*\.[0-9]*',/host: '$MYSQL_IP',/" "$SERVER_FILE"
  echo "已更新 server.js → host: '$MYSQL_IP'"
else
  echo "错误: 找不到 $SERVER_FILE"
  exit 1
fi

echo ""
echo "=== 3. 终止旧进程 ==="
fuser -k 3001/tcp 2>/dev/null || true
fuser -k 5173/tcp 2>/dev/null || true
sleep 2

echo ""
echo "=== 4. 启动后端 API 服务 ==="
cd "$PROJECT_DIR/server"
setsid node server.js > /tmp/api.log 2>&1 &
sleep 3

# 验证后端
if curl -s --max-time 3 http://127.0.0.1:3001/api/stats > /dev/null 2>&1; then
  echo "后端 API 启动成功 (端口 3001)"
else
  echo "警告: 后端 API 启动可能存在问题，请检查 /tmp/api.log"
fi

echo ""
echo "=== 5. 启动前端 Vite 服务 ==="
cd "$PROJECT_DIR"
setsid npx vite --host 0.0.0.0 --port 5173 > /tmp/vite.log 2>&1 &
sleep 4

# 验证前端
if curl -s --max-time 3 http://127.0.0.1:5173/ > /dev/null 2>&1; then
  echo "前端服务启动成功 (端口 5173)"
else
  echo "警告: 前端服务启动可能存在问题，请检查 /tmp/vite.log"
fi

echo ""
echo "=== 6. 获取访问地址 ==="
IP=$(ip addr show | grep -o '192\.168\.[0-9.]*' | head -1)
echo "访问地址: http://$IP:5173"
echo ""
echo "=== 启动完成 ==="