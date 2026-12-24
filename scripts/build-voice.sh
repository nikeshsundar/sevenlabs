#!/usr/bin/env bash
# Builds native/bin/calliope-voice.exe, the studio voice, from its source.
#
#   npm run build:voice
#
# scripts/build-voice.mjs fetches the two toolchains and then calls this.
# Needs git and uv (https://docs.astral.sh/uv).
set -euo pipefail
# With the line ends of Windows the patch would not fit.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false
cd "$(dirname "$0")/.."
HERE=$PWD
WORK=$HERE/bench
mkdir -p "$WORK/toolchain" "$WORK/src" "$WORK/build" native/bin

# Each step looks for what it makes itself, so one that was broken off is done again.
PY=$WORK/toolchain/py/Scripts
[ -e "$PY/python.exe" ] || uv venv --python 3.13 "$WORK/toolchain/py"
[ -e "$PY/cmake.exe" ] && [ -e "$PY/ninja.exe" ] || uv pip install --python "$PY/python.exe" cmake ninja
for needed in "$WORK/toolchain/llvm/bin/clang++.exe" "$WORK/toolchain/vk/ucrt64/bin/glslc.exe"; do
  if [ ! -e "$needed" ]; then
    echo "Missing: $needed. Start this with: npm run build:voice"
    exit 1
  fi
done

SOURCE=$WORK/src/omnivoice.cpp
if [ ! -d "$SOURCE" ]; then
  # It gets its name only when it is whole and has the patch.
  rm -rf "$SOURCE.new"
  git clone --recurse-submodules https://github.com/ServeurpersoCom/omnivoice.cpp "$SOURCE.new"
  git -C "$SOURCE.new" checkout "$(cat native/omnivoice.commit)"
  git -C "$SOURCE.new" submodule update --init --recursive
  git -C "$SOURCE.new" apply "$HERE/native/omnivoice.patch"
  mv "$SOURCE.new" "$SOURCE"
fi

export PATH="$WORK/toolchain/py/Scripts:$WORK/toolchain/llvm/bin:$WORK/toolchain/vk/ucrt64/bin:$PATH"
if [ ! -f "$WORK/build/vulkan/build.ninja" ]; then
  T=$(cygpath -m "$WORK/toolchain")
  cmake -S "$SOURCE" -B "$WORK/build/vulkan" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_C_COMPILER="$T/llvm/bin/clang.exe" -DCMAKE_CXX_COMPILER="$T/llvm/bin/clang++.exe" \
    -DCMAKE_EXE_LINKER_FLAGS=-static -DBUILD_SHARED_LIBS=OFF \
    -DGGML_VULKAN=ON -DGGML_LLAMAFILE=ON -DGGML_NATIVE=ON -DGGML_OPENMP=OFF \
    -DCMAKE_PREFIX_PATH="$T/vk/ucrt64" -DSPIRV-Headers_DIR="$T/vk/ucrt64/share/cmake/SPIRV-Headers" \
    -DVulkan_GLSLC_EXECUTABLE="$T/vk/ucrt64/bin/glslc.exe" \
    -DVulkan_INCLUDE_DIR="$T/vk/ucrt64/include" -DVulkan_LIBRARY="$T/vk/ucrt64/lib/libvulkan.dll.a" \
    -DCALLIOPE_NATIVE="$(cygpath -m "$HERE/native")"
fi
cmake --build "$WORK/build/vulkan" -j 8 --target calliope-voice
cp "$WORK/build/vulkan/calliope-voice.exe" native/bin/
echo "native/bin/calliope-voice.exe is ready"
