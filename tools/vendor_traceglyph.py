#!/usr/bin/env python3
"""Copies TraceGlyph's tech-detect.js (by mthcht) into src/ext/traceglyph/ unchanged.
Usage: vendor_traceglyph.py <path to a traceglyph checkout>"""
import shutil, sys, pathlib
src = pathlib.Path(sys.argv[1]) / "tech-detect.js"
dst = pathlib.Path(__file__).resolve().parent.parent / "src/ext/traceglyph/tech-detect.js"
shutil.copyfile(src, dst)
print("copied", src, "->", dst)
