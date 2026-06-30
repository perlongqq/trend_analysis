#!/bin/bash
# 趋势分析系统管理脚本
# 用法: ./start.sh {start|stop|restart|restart-backend|restart-frontend|status|monitor}

PROJECT_DIR="/root/1/home/web/html/trend_analysis"
SERVER_FILE="$PROJECT_DIR/server/server.js"
DB_CONFIG="$PROJECT_DIR/server/db.config.json"
MONITOR_PID_FILE="/tmp/trend_monitor.pid"
LOG_DIR="/var/log/trend"
mkdir -p "$LOG_DIR"

# 通过端口 3001 获取后端 PID，避免误杀其他 node 服务
backend_pid() { fuser 3001/tcp 2>/dev/null; }

# 获取 MySQL 容器 IP 并更新 db.config.json
detect_mysql() {
  local container=""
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
    echo "错误: 找不到 MySQL 容器"
    return 1
  fi
  MYSQL_IP=$(docker inspect "$container" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' 2>/dev/null || echo "")
  if [ -z "$MYSQL_IP" ]; then
    echo "错误: 无法获取容器 $container 的 IP 地址"
    return 1
  fi
  echo "MySQL 容器: $container, IP: $MYSQL_IP"
  if [ -f "$DB_CONFIG" ]; then
    sed -i 's/"host": *"[^"]*"/"host": "'"$MYSQL_IP"'"/' "$DB_CONFIG"
  else
    echo "错误: 找不到 $DB_CONFIG"
    return 1
  fi
}

start_backend() {
  detect_mysql || exit 1
  echo "启动后端 API 服务..."
  # 强制释放端口，防止旧进程残留导致 EADDRINUSE
  fuser -k 3001/tcp 2>/dev/null || true
  sleep 1
  cd "$PROJECT_DIR/server"
  setsid node server.js > "$LOG_DIR/api.log" 2>&1 &
  sleep 3
  if curl -s --max-time 3 http://127.0.0.1:3001/api/stats > /dev/null 2>&1; then
    echo "后端 API 启动成功 (端口 3001)"
  else
    echo "警告: 后端 API 启动可能存在问题，请检查 $LOG_DIR/api.log"
  fi
}

start_frontend() {
  if pgrep -f "vite.*5173" > /dev/null 2>&1; then
    echo "前端服务已在运行 (PID $(pgrep -f 'vite.*5173' | head -1))"
    return 0
  fi
  echo "启动前端 Vite 服务..."
  cd "$PROJECT_DIR"
  setsid npx vite --host 0.0.0.0 --port 5173 > "$LOG_DIR/vite.log" 2>&1 &
  sleep 4
  if curl -s --max-time 3 http://127.0.0.1:5173/ > /dev/null 2>&1; then
    echo "前端服务启动成功 (端口 5173)"
  else
    echo "警告: 前端服务启动可能存在问题，请检查 $LOG_DIR/vite.log"
  fi
}

stop_backend() {
  local pid=$(backend_pid)
  if [ -n "$pid" ]; then
    kill "$pid" 2>/dev/null || true
    sleep 1
    fuser -k 3001/tcp 2>/dev/null || true
    echo "后端服务已停止"
  else
    echo "后端服务未运行"
  fi
}

stop_frontend() {
  if pgrep -f "vite.*5173" > /dev/null 2>&1; then
    pkill -f "vite.*5173" 2>/dev/null || true
    echo "前端服务已停止"
  else
    echo "前端服务未运行"
  fi
}

status_services() {
  local all_ok=true
  local bk_pid=$(backend_pid)
  if [ -n "$bk_pid" ]; then
    echo "后端 API     [运行中]  PID $bk_pid"
    echo "             端口 3001 已监听"
  else
    echo "后端 API     [已停止]"
    all_ok=false
  fi
  if pgrep -f "vite.*5173" > /dev/null 2>&1; then
    echo "前端服务     [运行中]  PID $(pgrep -f 'vite.*5173' | head -1)"
    local fe_port=$(ss -tlnp 2>/dev/null | grep 5173 || echo "")
    [ -n "$fe_port" ] && echo "             端口 5173 已监听" || echo "             端口 5173 未监听"
  else
    echo "前端服务     [已停止]"
    all_ok=false
  fi
  if pgrep -f "start\.sh monitor" | grep -v $$ | grep -v "$(pgrep -f 'start\.sh status' | head -1 2>/dev/null)" > /dev/null 2>&1; then
    echo "监控守护进程 [运行中]  PID $(pgrep -f 'start\.sh monitor' | grep -v $$ | grep -v "$(pgrep -f 'start\.sh status' | head -1 2>/dev/null)" | head -1)"
  else
    echo "监控守护进程 [已停止]"
  fi
  if [ -f "$MONITOR_PID_FILE" ]; then
    local mpid=$(cat "$MONITOR_PID_FILE")
    if kill -0 "$mpid" 2>/dev/null; then
      echo "监控 PID 文件: $mpid (有效)"
    else
      echo "监控 PID 文件: $mpid (已失效)"
    fi
  fi
  $all_ok && return 0 || return 1
}

show_address() {
  local ip=$(ip addr show | grep -o '192\.168\.[0-9.]*' | head -1)
  [ -z "$ip" ] && ip=$(ip addr show | grep -o '10\.[0-9.]*' | head -1)
  [ -z "$ip" ] && ip=$(hostname -I | awk '{print $1}')
  echo "访问地址: http://$ip:5173"
}

start_all() {
  detect_mysql || exit 1
  stop_monitor 2>/dev/null
  stop_backend 2>/dev/null
  stop_frontend 2>/dev/null
  sleep 1
  start_backend
  start_frontend
  show_address
  echo "=== 所有服务启动完成 ==="
}

monitor_loop() {
  echo "$$" > "$MONITOR_PID_FILE"
  echo "监控守护进程已启动 (PID $$)"
  while true; do
    # 检查后端
    if [ -z "$(backend_pid)" ]; then
      echo "[$(date '+%Y-%m-%d %H:%M:%S')] 后端服务异常退出，正在重启..."
      cd "$PROJECT_DIR/server"
      setsid node server.js > "$LOG_DIR/api.log" 2>&1 &
      sleep 3
      if curl -s --max-time 3 http://127.0.0.1:3001/api/stats > /dev/null 2>&1; then
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] 后端服务已自动恢复"
      else
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] 后端服务自动恢复失败，请检查 $LOG_DIR/api.log"
      fi
    fi
    # 检查前端
    if ! pgrep -f "vite.*5173" > /dev/null 2>&1; then
      echo "[$(date '+%Y-%m-%d %H:%M:%S')] 前端服务异常退出，正在重启..."
      cd "$PROJECT_DIR"
      setsid npx vite --host 0.0.0.0 --port 5173 > "$LOG_DIR/vite.log" 2>&1 &
      sleep 4
      if curl -s --max-time 3 http://127.0.0.1:5173/ > /dev/null 2>&1; then
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] 前端服务已自动恢复"
      else
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] 前端服务自动恢复失败，请检查 $LOG_DIR/vite.log"
      fi
    fi
    # 周期性检测 MySQL 容器 IP 是否变更
    local current_ip=$(docker inspect mysql --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' 2>/dev/null || echo "")
    local configured_ip=$(grep -oP '"host": *"\K[^"]+' "$DB_CONFIG" 2>/dev/null || echo "")
    if [ -n "$current_ip" ] && [ -n "$configured_ip" ] && [ "$current_ip" != "$configured_ip" ]; then
      echo "[$(date '+%Y-%m-%d %H:%M:%S')] MySQL IP 已变更 ($configured_ip → $current_ip)，更新配置并重启后端..."
      sed -i 's/"host": *"'$configured_ip'"/"host": "'$current_ip'"/' "$DB_CONFIG"
      stop_backend
      sleep 1
      start_backend
    fi
    sleep 30
  done
}

start_monitor() {
  if [ -f "$MONITOR_PID_FILE" ]; then
    local old_pid=$(cat "$MONITOR_PID_FILE")
    if kill -0 "$old_pid" 2>/dev/null; then
      echo "监控守护进程已在运行 (PID $old_pid)"
      return 0
    fi
    rm -f "$MONITOR_PID_FILE"
  fi
  # 先确保服务已启动
  start_all
  # 以后台方式启动监控
  setsid bash -c "cd $PROJECT_DIR && exec nohup ./start.sh monitor > $LOG_DIR/monitor.log 2>&1 &"
  sleep 1
  local new_pid=$(cat "$MONITOR_PID_FILE" 2>/dev/null || echo "")
  if [ -n "$new_pid" ]; then
    echo "监控守护进程已启动 (PID $new_pid)"
  else
    echo "监控守护进程启动失败"
  fi
}

stop_monitor() {
  if [ -f "$MONITOR_PID_FILE" ]; then
    local old_pid=$(cat "$MONITOR_PID_FILE")
    kill "$old_pid" 2>/dev/null || true
    rm -f "$MONITOR_PID_FILE"
    echo "监控守护进程已停止"
  else
    echo "监控守护进程未运行"
  fi
}

if [ $# -eq 0 ]; then
  while true; do
    clear 2>/dev/null || true
    echo "============================================"
    echo "  趋势分析系统管理脚本"
    echo "============================================"
    echo ""
    fe_pid="$(pgrep -f 'vite.*5173' | head -1 2>/dev/null || echo '-')"
    bk_pid="$(backend_pid || echo '-')"
    mn_pid="$(pgrep -f 'start\.sh monitor' | grep -v $$ | grep -v "$(pgrep -f 'start\.sh status' | head -1 2>/dev/null)" | head -1 2>/dev/null || echo '-')"
    fe_port="$(ss -tlnp 2>/dev/null | grep 5173 > /dev/null 2>&1 && echo '是' || echo '否')"
    bk_port="$(ss -tlnp 2>/dev/null | grep 3001 > /dev/null 2>&1 && echo '是' || echo '否')"
    printf "  %-12s %-12s %-12s %-11s %s\n" "前端/后端" "状  态" "端口号" "PID" "监听状态"
    printf "  %-12s %-12s %-12s %-11s %s\n" \
        "前端" \
        "$([ -n "$fe_pid" ] && echo '运行中' || echo '已停止')" \
        "5173" \
        "${fe_pid:-无}" \
        "$([ -n "$fe_pid" ] && echo '监听中' || echo '未监听')"

    printf "  %-12s %-12s %-12s %-11s %s\n" \
        "后端" \
        "$([ -n "$bk_pid" ] && echo '运行中' || echo '已停止')" \
        "3001" \
        "${bk_pid:-无}" \
        "$([ -n "$bk_pid" ] && echo '监听中' || echo '未监听')"
#    printf "  %-12s %-12s %-12s %-11s %s\n" "前端/后端 | " "状  态 | " "端口号 | " "PID | " "监听状态"
#    printf "  %-12s %-12s %-12s %-11s %s\n" "   前端   | " "$(pgrep -f 'vite.*5173' > /dev/null 2>&1 && echo '运行中' || echo '已停止')" "| ""5173" "|" "$fe_pid" "$fe_port"
#    printf "  %-12s %-12s %-12s %-11s %s\n" "   后端   | " "$(backend_pid > /dev/null 2>&1 && echo '运行中' || echo '已停止')" "|" "3001" "|" "$bk_pid" "|" "$bk_port"
#    printf "  %-8s %-6s %-5s %-10s %s\n\n" "监控" "$(pgrep -f 'start\.sh monitor' | grep -v $$ | grep -v "$(pgrep -f 'start\.sh status' | head -1 2>/dev/null)" > /dev/null 2>&1 && echo '运行中' || echo '已停止')" "-" "$mn_pid" "-"
    echo "请选择操作："
    echo "  1) 启动全部服务"
    echo "  2) 停止全部服务"
    echo "  3) 重启后端"
    echo "  4) 重启前端"
    echo "  5) 启动监控守护进程"
    echo "  6) 停止监控守护进程"
    echo "  0) 退出"
    echo ""
    read -p "输入数字 (0-6): " choice
    case "$choice" in
      1) start_all ;;
      2) stop_monitor; stop_backend; stop_frontend; echo "所有服务已停止" ;;
      3) stop_backend; sleep 1; start_backend; echo "后端服务已重启" ;;
      4) stop_frontend; sleep 1; start_frontend; echo "前端服务已重启" ;;
      5) start_monitor ;;
      6) stop_monitor ;;
      0) exit 0 ;;
      *) echo "无效选择"; sleep 1; continue ;;
    esac
    echo ""
    read -n 1 -s -p "按任意键返回菜单..."
    echo
  done
fi

case "$1" in
  start|restart|restart-all)
    start_all
    ;;
  start-all)
    start_all
    ;;
  restart-backend)
    stop_backend; sleep 1; start_backend
    echo "后端服务已重启"
    ;;
  restart-frontend)
    stop_frontend; sleep 1; start_frontend
    echo "前端服务已重启"
    ;;
  stop)
    stop_monitor
    stop_backend
    stop_frontend
    echo "所有服务已停止"
    ;;
  status)
    status_services
    ;;
  monitor)
    monitor_loop
    ;;
  monitor-start)
    start_monitor
    ;;
  monitor-stop)
    stop_monitor
    ;;
  *)
    echo "用法: $0 {start|stop|restart|restart-backend|restart-frontend|status|monitor|monitor-start|monitor-stop}"
    echo ""
    echo "  start             启动/重启全部服务"
    echo "  stop              停止全部服务"
    echo "  restart           同 start"
    echo "  restart-backend   仅重启后端"
    echo "  restart-frontend  仅重启前端"
    echo "  status            查看运行状态"
    echo "  monitor           前台启动监控守护进程"
    echo "  monitor-start     后台启动监控守护进程（自动启动全部服务）"
    echo "  monitor-stop      停止监控守护进程"
    exit 1
    ;;
esac
