#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COLLECTOR_SRC="${SCRIPT_DIR}/duckhaus-metrics-collector.py"
COLLECTOR_DST="/usr/local/bin/duckhaus-metrics-collector.py"
TEXTFILE_DIR="/var/lib/prometheus/node-exporter"

sudo apt-get update
sudo apt-get install -y prometheus-node-exporter

if ! grep -q "collector.textfile.directory=${TEXTFILE_DIR}" /etc/default/prometheus-node-exporter; then
  sudo sed -i "s#^ARGS=.*#ARGS=\"--collector.textfile.directory=${TEXTFILE_DIR}\"#" /etc/default/prometheus-node-exporter
fi

sudo mkdir -p "$TEXTFILE_DIR"
sudo cp "$COLLECTOR_SRC" "$COLLECTOR_DST"
sudo chmod +x "$COLLECTOR_DST"

cat <<'SERVICE' | sudo tee /etc/systemd/system/duckhaus-metrics-collector.service >/dev/null
[Unit]
Description=Collect duckhaus archive metrics for Prometheus
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/duckhaus-metrics-collector.py
SERVICE

cat <<'TIMER' | sudo tee /etc/systemd/system/duckhaus-metrics-collector.timer >/dev/null
[Unit]
Description=Run duckhaus metrics collector every 30 seconds

[Timer]
OnBootSec=30s
OnUnitActiveSec=30s
AccuracySec=1s
Unit=duckhaus-metrics-collector.service
Persistent=true

[Install]
WantedBy=timers.target
TIMER

sudo systemctl daemon-reload
sudo systemctl enable --now prometheus-node-exporter.service
sudo systemctl enable --now duckhaus-metrics-collector.timer

echo "monitoring enabled; add duckhaus to Prometheus as a node target on port 9100"
