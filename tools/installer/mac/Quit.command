#!/bin/sh
# Stops the espLadder helper (the app has no window of its own).
if pkill -f "espLadder.app/Contents/Resources/runtime/node"; then echo "espLadder was stopped."; else echo "espLadder was not running."; fi
sleep 1
