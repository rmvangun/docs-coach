#!/bin/sh
# Usage: with-timeout.sh <seconds> <command...>. macOS has no timeout(1).
s=$1; shift
exec perl -e 'alarm shift; exec @ARGV' "$s" "$@"
