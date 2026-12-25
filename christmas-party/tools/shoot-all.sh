#!/bin/sh
# Plays every game in six browsers at once. sh tools/shoot-all.sh <outDir> [people] [width] [height]
cd "$(dirname "$0")/.." || exit 1
for set in reindeer-race,santa-snooze find-the-elf,frosty-five stocking-stuffer,trivia hot-cocoa,charades elf-impostor,jingle-count sketch-off,who-said-that; do
  node tools/shoot-games.mjs "$1" "${2:-5}" "${3:-390}" "${4:-844}" "$set" &
done
wait
