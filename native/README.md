# The studio voice

`calliope-voice.cpp` is a small program around
[omnivoice.cpp](https://github.com/ServeurpersoCom/omnivoice.cpp) (MIT). It loads the
model once and then takes one JSON request per line; the head of the file shows them all.

`omnivoice.patch` changes the library, at the commit in `omnivoice.commit`:

- the two passes of every step run one after the other, without padding the shorter one.
  On an Intel UHD this takes a quarter less time;
- `on_step` reports progress and can stop a line in the middle;
- `OV_THREADS` sets the number of threads;
- it builds with llvm-mingw.

## Building

`npm run build:voice`. It needs [Git](https://git-scm.com/download/win) and
[uv](https://docs.astral.sh/uv), and fetches the rest itself, at fixed versions and checked:
[llvm-mingw](https://github.com/mstorsjo/llvm-mingw), and the Vulkan tools of [MSYS2](https://packages.msys2.org).
Both are only unpacked into `bench/toolchain`, never installed.

`GGML_NATIVE` is on: the program is made for the processor it is built on.
