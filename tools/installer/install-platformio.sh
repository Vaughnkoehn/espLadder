#!/bin/sh
# Installs PlatformIO (the firmware build and USB flashing tool) for the current user, in the place the espLadder helper
# looks first: ~/.platformio/penv. Needs Python 3.8 or newer and an internet connection. Changes nothing else.
# --check only reports what is there.
PENV="$HOME/.platformio/penv"
PIO="$PENV/bin/pio"

find_python() {
  for c in python3 python; do
    if command -v "$c" >/dev/null 2>&1; then
      v=$("$c" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null) || continue
      maj=${v%%.*}; min=${v##*.}
      if [ "$maj" -ge 3 ] && [ "$min" -ge 8 ]; then echo "$c"; return 0; fi
    fi
  done
  return 1
}

PY=$(find_python)
if [ -x "$PIO" ]; then FOUND="$PIO"; elif command -v pio >/dev/null 2>&1; then FOUND=$(command -v pio); else FOUND=""; fi

if [ "$1" = "--check" ]; then
  echo "pio: ${FOUND:-not found}"; echo "python: ${PY:-not found}"; exit 0
fi
if [ -n "$FOUND" ]; then echo "PlatformIO is already installed ($FOUND)."; exit 0; fi
if [ -z "$PY" ]; then
  echo "Python 3.8 or newer was not found."
  echo "On a Mac, install the Command Line Tools (run: xcode-select --install) or Python from https://www.python.org/downloads/ and run this again."
  exit 10
fi
echo "Installing PlatformIO into $PENV (about 100 MB now, about 1 GB more on the first firmware build)."
"$PY" -m venv "$PENV" || { echo "Could not create the Python environment. Check that Python 3.8 or newer is installed, then run this again."; exit 11; }
"$PENV/bin/python" -m pip install --upgrade pip setuptools wheel
"$PENV/bin/python" -m pip install platformio || { echo "pip could not install PlatformIO. Check the internet connection and try again."; exit 12; }
echo "Done: $("$PIO" --version)"
