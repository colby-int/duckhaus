#!/usr/bin/env bash
set -euo pipefail

DEVICE="${1:-/dev/sdb}"
MOUNT_POINT="${2:-/srv/duckhaus-data}"
LABEL="${3:-duckhaus-data}"

if [[ ! -b "$DEVICE" ]]; then
  echo "device not found: $DEVICE" >&2
  exit 1
fi

if ! blkid "$DEVICE" >/dev/null 2>&1; then
  sudo mkfs.ext4 -L "$LABEL" "$DEVICE"
fi

UUID="$(blkid -s UUID -o value "$DEVICE")"
if [[ -z "$UUID" ]]; then
  echo "failed to determine UUID for $DEVICE" >&2
  exit 1
fi

sudo mkdir -p "$MOUNT_POINT"
if ! grep -q "$UUID" /etc/fstab; then
  echo "UUID=$UUID $MOUNT_POINT ext4 defaults,nofail 0 2" | sudo tee -a /etc/fstab >/dev/null
fi

sudo mount -a
sudo chown -R "$USER":"$USER" "$MOUNT_POINT"

mkdir -p "$MOUNT_POINT"/{catalog,prepared,raw}
echo "mounted $DEVICE at $MOUNT_POINT"
