# Moves the visible pointer on an X display for scripts/record-demos.mjs. Reads "x y [click]" lines.
import ctypes, math, sys, time
x11, xtst = ctypes.CDLL('libX11.so.6'), ctypes.CDLL('libXtst.so.6')
x11.XOpenDisplay.restype = ctypes.c_void_p
display = ctypes.c_void_p(x11.XOpenDisplay(None))
at = (640, 400)
for line in sys.stdin:
    x, y, *click = line.split()
    to = (round(float(x)), round(float(y)))
    steps = max(6, int(math.dist(at, to) / 30))
    for i in range(1, steps + 1):
        t = i / steps
        t = t * t * (3 - 2 * t)
        xtst.XTestFakeMotionEvent(display, -1, round(at[0] + (to[0] - at[0]) * t), round(at[1] + (to[1] - at[1]) * t), 0)
        x11.XFlush(display)
        time.sleep(.012)
    at = to
    if click:
        time.sleep(.12)
        for down in (1, 0):
            xtst.XTestFakeButtonEvent(display, 1, down, 0)
            x11.XFlush(display)
            time.sleep(.05)
    print('ok', flush=True)
