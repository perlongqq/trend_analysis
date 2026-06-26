#!/bin/bash
# 查看 MySQL 容器的 IP 地址
# 用法: ./mysql-ip.sh [-u]

PROJECT_DIR="/home/web/html/trend_analysis"
DB_CONFIG="$PROJECT_DIR/server/db.config.json"

container=""
for name in mysql trend-analysis-mysql lab_trend_mysql; do
  if docker inspect "$name" >/dev/null 2>&1; then
    container="$name"
    break
  fi
done

if [ -z "$container" ]; then
  container=$(docker ps --format '{{.Names}}' 2>/dev/null | grep -i mysql | head -1)
fi

if [ -z "$container" ]; then
  echo "错误: 找不到 MySQL 容器" >&2
  exit 1
fi

ip=$(docker inspect "$container" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' 2>/dev/null || echo "")

if [ -z "$ip" ]; then
  echo "错误: 无法获取容器 $container 的 IP 地址" >&2
  exit 1
fi

echo "MySQL 容器: $container"
echo "IP 地址: $ip"

if [ "$1" = "-u" ] && [ -f "$DB_CONFIG" ]; then
  configured=$(grep -oP '"host": *"\K[^"]+' "$DB_CONFIG" 2>/dev/null || echo "")
  if [ "$ip" != "$configured" ]; then
    sed -i 's/"host": *"[^"]*"/"host": "'"$ip"'"/' "$DB_CONFIG"
    echo "已更新 $DB_CONFIG: $configured → $ip"
  else
    echo "配置文件中 IP 已是最新"
  fi
fi
