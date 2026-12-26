#!/bin/bash
# Optional, explicit install for Apple Silicon. Does not copy weights into Git.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$(pwd)"
home="${ANIMA_HOME:-$root/../.anima-local}"
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]]; then
  echo '此安装脚本供 Apple 芯片的 Mac 使用。其他设备可自行运行兼容模型并在设置里连接。' >&2
  exit 1
fi
case "${1:-text}" in
  text) ;;
  *) echo '本安装器只安装故事模型。绘图通过 Aimon 的 gpt-image 完成。' >&2; exit 2 ;;
esac
mkdir -p "$home"
cd "$home"
fetch_verified() {
  local url="$1" dest="$2" expected="$3"
  mkdir -p "$(dirname "$dest")"
  if [[ ! -f "$dest" ]]; then
    curl --fail --show-error --location --proto '=https' --retry 4 --continue-at - \
      --output "$dest.partial" "$url"
    printf '%s  %s\n' "$expected" "$dest.partial" | shasum -a 256 -c -
    mv -n "$dest.partial" "$dest"
  else
    printf '%s  %s\n' "$expected" "$dest" | shasum -a 256 -c -
  fi
}
fetch_verified https://github.com/ggml-org/llama.cpp/releases/download/b13702/llama-b13702-bin-macos-arm64.tar.gz \
  llama.tar.gz a48379634844f6b7a1b3f87db1a253bd771b898ba3a09c05e08154dd571a2de2
if [[ ! -x llama-b13702/llama-server ]]; then tar -xzf llama.tar.gz; fi
file=Qwen3.6-35B-A3B-UD-Q3_K_XL.gguf
fetch_verified "https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF/resolve/a483e9e6cbd595906af30beda3187c2663a1118c/$file" \
  "$file" a832b9689925f1bd335bbe985cdfb06c36bf2cf268f4f8f6eceafa3ceb515617
echo '本机文字模型校验完成。绘图通过 Aimon 的 gpt-image 完成。'
