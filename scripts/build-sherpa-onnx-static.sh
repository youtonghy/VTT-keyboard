#!/usr/bin/env bash
# 从固定上游 commit 编译 sherpa-onnx 静态库，用于在 sherpa-onnx v2.0.5 正式发布前
# 本地构建/测试 Cohere Transcribe 2.0 Nano（包含 PR #4481 / #4493 / #4535 / #4536）。
#
# 用法：
#   ./scripts/build-sherpa-onnx-static.sh
#   SHERPA_ONNX_LIB_DIR="$(./scripts/build-sherpa-onnx-static.sh --print-lib-dir)" bun run tauri build

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SHERPA_ONNX_COMMIT="${SHERPA_ONNX_COMMIT:-d8a2715fa3caee34853981eba59081e05d67419b}"
SHORT_SHA="${SHERPA_ONNX_COMMIT:0:12}"

WORK_ROOT="${ROOT_DIR}/src-tauri/target/sherpa-onnx-custom/${SHORT_SHA}"
SRC_DIR="${WORK_ROOT}/src"
BUILD_DIR="${WORK_ROOT}/build"
INSTALL_DIR="${WORK_ROOT}/install"
LIB_DIR="${INSTALL_DIR}/lib"
TARBALL_PATH="${WORK_ROOT}/sherpa-onnx-${SHORT_SHA}.tar.gz"

REQUIRED_LIBS=(
  libsherpa-onnx-c-api.a
  libsherpa-onnx-core.a
  libkaldi-hmm-gmm-core.a
  libkaldi-native-io-core.a
  libkaldi-decoder-core.a
  libsherpa-onnx-kaldifst-core.a
  libsherpa-onnx-fstfar.a
  libsherpa-onnx-fstlookahead.a
  libsherpa-onnx-fstngram.a
  libsherpa-onnx-fst.a
  libkaldi-native-fbank-core.a
  libkissfft-float.a
  libonnxruntime.a
  libssentencepiece_core.a
  libutf8proc.a
)

all_libs_present() {
  for lib in "${REQUIRED_LIBS[@]}"; do
    if [[ ! -f "${LIB_DIR}/${lib}" ]]; then
      return 1
    fi
  done
  return 0
}

if [[ "${1:-}" == "--print-lib-dir" ]]; then
  echo "${LIB_DIR}"
  exit 0
fi

if all_libs_present; then
  echo "sherpa-onnx static libs (${SHORT_SHA}) already built at: ${LIB_DIR}" >&2
  echo "${LIB_DIR}"
  exit 0
fi

mkdir -p "${WORK_ROOT}"

if [[ ! -f "${SRC_DIR}/CMakeLists.txt" ]]; then
  echo "Downloading sherpa-onnx@${SHORT_SHA}..." >&2
  curl --fail --location --retry 3 --retry-all-errors \
    "https://github.com/k2-fsa/sherpa-onnx/archive/${SHERPA_ONNX_COMMIT}.tar.gz" \
    --output "${TARBALL_PATH}"
  rm -rf "${SRC_DIR}"
  mkdir -p "${SRC_DIR}"
  tar -xzf "${TARBALL_PATH}" --strip-components=1 -C "${SRC_DIR}"
fi

CMAKE_GENERATOR_ARGS=()
if command -v ninja >/dev/null 2>&1; then
  CMAKE_GENERATOR_ARGS=(-G Ninja)
fi

OSX_ARGS=()
if [[ "$(uname -s)" == "Darwin" ]]; then
  OSX_ARGS=(-DCMAKE_OSX_ARCHITECTURES="$(uname -m)")
fi

JOBS="$(sysctl -n hw.ncpu 2>/dev/null || nproc 2>/dev/null || echo 4)"

echo "Configuring sherpa-onnx static build (${SHORT_SHA})..." >&2
cmake -S "${SRC_DIR}" -B "${BUILD_DIR}" \
  "${CMAKE_GENERATOR_ARGS[@]}" \
  "${OSX_ARGS[@]}" \
  -DBUILD_SHARED_LIBS=OFF \
  -DCMAKE_BUILD_TYPE=Release \
  -DSHERPA_ONNX_ENABLE_C_API=ON \
  -DSHERPA_ONNX_ENABLE_TTS=OFF \
  -DSHERPA_ONNX_ENABLE_BINARY=OFF \
  -DSHERPA_ONNX_ENABLE_TESTS=OFF \
  -DSHERPA_ONNX_ENABLE_PYTHON=OFF \
  -DSHERPA_ONNX_ENABLE_PORTAUDIO=OFF \
  -DSHERPA_ONNX_ENABLE_CHECK=OFF \
  -DCMAKE_INSTALL_PREFIX="${INSTALL_DIR}"

echo "Building sherpa-onnx static libs with ${JOBS} jobs..." >&2
cmake --build "${BUILD_DIR}" --target install -j "${JOBS}"

if ! all_libs_present; then
  echo "Error: some expected static libraries are missing from ${LIB_DIR}:" >&2
  for lib in "${REQUIRED_LIBS[@]}"; do
    if [[ ! -f "${LIB_DIR}/${lib}" ]]; then
      echo "  missing: ${lib}" >&2
    fi
  done
  exit 1
fi

echo "Built sherpa-onnx static libs (${SHORT_SHA}) successfully: ${LIB_DIR}" >&2
echo "${LIB_DIR}"
