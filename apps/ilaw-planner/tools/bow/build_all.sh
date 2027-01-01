#!/bin/bash
# Makes every BoW of the app again from the DepEd texts (branch bow-files):  bash build_all.sh <folder bow-text>
cd "$(dirname "$0")" && W=../../web/src/data/bow
for s in grade8 grades english filipino_el electives kinder; do echo "== $s"; python3 $s.py "$1" $W | grep "^!!" | grep -v "LOST\|five days"; done
rm -rf __pycache__; ls $W | wc -l
