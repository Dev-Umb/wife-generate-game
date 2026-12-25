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
case "${1:-both}" in
  text|art|both) choice="${1:-both}" ;;
  *) echo 'npm run models -- text | art | both' >&2; exit 2 ;;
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
if [[ "$choice" != art ]]; then
  fetch_verified https://github.com/ggml-org/llama.cpp/releases/download/b13702/llama-b13702-bin-macos-arm64.tar.gz \
    llama.tar.gz a48379634844f6b7a1b3f87db1a253bd771b898ba3a09c05e08154dd571a2de2
  if [[ ! -x llama-b13702/llama-server ]]; then tar -xzf llama.tar.gz; fi
  file=Qwen3.6-35B-A3B-UD-Q3_K_XL.gguf
  fetch_verified "https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF/resolve/a483e9e6cbd595906af30beda3187c2663a1118c/$file" \
    "$file" a832b9689925f1bd335bbe985cdfb06c36bf2cf268f4f8f6eceafa3ceb515617
fi
if [[ "$choice" != text ]]; then
  command -v uv >/dev/null || { echo '绘图环境需要 uv。' >&2; exit 1; }
  if [[ ! -x art-env/bin/python ]]; then uv venv art-env --python 3.12; fi
  uv pip install --python art-env/bin/python mflux==0.25.0
  url=https://huggingface.co/mflux-community/z-image-turbo-mflux-q4/resolve/f427e257d8e6ffa03edd4d9ac554a05809da456c
  while read -r sha file; do
    fetch_verified "$url/$file" "z-image/$file" "$sha"
  done <<'FILES'
ecf4b7e89098b92e79e8910ff6ddef8e7fbc1c5d6dffc930faf903bde06c9d07 text_encoder/0.safetensors
8b32bbec7881a83ca6f9de71c131c20881447e31f1d46cebb2d3720591026be8 text_encoder/1.safetensors
0beda6f2b898d2aacce9f9adfa2708b9b8afb55e88f222bb68c9b7c64c6be741 text_encoder/model.safetensors.index.json
a55ee1b1660128b7098723e0abcd92caa0788061051c62d51cbe87d9cf1974d8 tokenizer/chat_template.jinja
be75606093db2094d7cd20f3c2f385c212750648bd6ea4fb2bf507a6a4c55506 tokenizer/tokenizer.json
1cc816812993bff176eb4f7495433b736f06fba9b6e7b05cac7b4a1780650c95 tokenizer/tokenizer_config.json
6dd1c55ab672d2148171b13b9c6e719465aecf12743ccb6d97d5ee1978f7e9ba transformer/0.safetensors
135062103c799495abe92f9966b163f39498b590a2244954679c0d709acb8b61 transformer/1.safetensors
0df7a81a99805452f75e45a9887b1d5fcb9fd99dca8da23878f242abdb708f5e transformer/model.safetensors.index.json
531f8197f218382e2f5d300bee1a0b42edbc50ad7f181e37e994b9d1ca471a58 vae/0.safetensors
ba128a93e6b3c2272c89d77a9df440d22b5ab558855884fc7cd02d1392c617bb vae/model.safetensors.index.json
FILES
fi
echo '模型文件校验完成。'
