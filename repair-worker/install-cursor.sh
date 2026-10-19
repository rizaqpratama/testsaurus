#!/bin/sh
set -eu
version="$1"
case "$(dpkg --print-architecture)" in
  arm64) arch=arm64 ;;
  amd64) arch=x64 ;;
  *) echo 'Unsupported Cursor worker architecture' >&2; exit 1 ;;
esac
artifact="$version/linux/$arch/agent-cli-package.tar.gz"
checksum="$(awk -v artifact="$artifact" '$2 == artifact { print $1 }' /tmp/cursor-checksums.txt)"
test "${#checksum}" -eq 64 || { echo 'Cursor release has no reviewed checksum' >&2; exit 1; }
curl --fail --show-error --location --retry 3 "https://downloads.cursor.com/lab/$artifact" -o /tmp/cursor-agent.tar.gz
printf '%s  %s\n' "$checksum" /tmp/cursor-agent.tar.gz | sha256sum --check -
mkdir -p /opt/cursor-agent
tar --strip-components=1 -xzf /tmp/cursor-agent.tar.gz -C /opt/cursor-agent
test "$(/opt/cursor-agent/cursor-agent --disable-auto-update --version)" = "$version"
ln -s /opt/cursor-agent/cursor-agent /usr/local/bin/agent
rm /tmp/cursor-agent.tar.gz /tmp/cursor-checksums.txt
