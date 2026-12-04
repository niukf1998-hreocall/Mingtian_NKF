#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
if ! command -v javac >/dev/null || [[ "$(javac -version 2>&1)" != "javac 21."* ]]; then
  echo "需要 JDK 21。请检查 JAVA_HOME 和 PATH。" >&2
  exit 1
fi
if [[ ! -f .env ]]; then
  cp -n .env.example .env
fi
set -a
source ./.env
set +a
if command -v mvn >/dev/null; then
  maven=(mvn)
else
  maven_version=3.9.11
  tool_dir="$PWD/.cache/java"
  download_url="https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/$maven_version/apache-maven-$maven_version-bin.tar.gz"
  maven=("$tool_dir/apache-maven-$maven_version/bin/mvn")
  if [[ ! -x "${maven[0]}" ]]; then
    mkdir -p "$tool_dir"
    download_dir="$(mktemp -d "$tool_dir/download.XXXXXX")"
    trap 'rm -rf "$download_dir"' EXIT
    curl -fsSLo "$download_dir/maven.tar.gz" "$download_url"
    curl -fsSLo "$download_dir/maven.sha512" "$download_url.sha512"
    expected_checksum="$(cat "$download_dir/maven.sha512")"
    [[ "$expected_checksum" =~ ^[0-9a-fA-F]{128}$ ]]
    printf '%s  %s\n' "$expected_checksum" "$download_dir/maven.tar.gz" | sha512sum -c -
    tar -xzf "$download_dir/maven.tar.gz" -C "$tool_dir"
    rm -rf "$download_dir"
    trap - EXIT
  fi
fi
"${maven[@]}" -B -q -Dmaven.repo.local="$PWD/.cache/maven" clean package
exec java -jar target/mingtian-cms-1.0.0.jar
