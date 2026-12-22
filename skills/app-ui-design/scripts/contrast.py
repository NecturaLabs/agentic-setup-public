#!/usr/bin/env python3
"""WCAG contrast of OKLCH colour pairs.

    contrast.py "0.46 0.008 265" "1 0 0" ["0.52 0.008 265" "0.967 0.002 265" ...]

Each pair is foreground then background, as "L C H" or "oklch(L C H)". Prints each ratio and flags text pairs below
4.5:1. Pure arithmetic: OKLCH to linear sRGB (Ottosson), clamped, then relative luminance.
"""

import math
import re
import sys


def parse(colour):
    """ "0.52 0.19 27" or "oklch(0.52 0.19 27)" (alpha ignored) as (L, C, H)."""
    numbers = re.findall(r"-?\d*\.?\d+", colour.split("/")[0])
    if len(numbers) != 3:
        sys.exit(f"not an OKLCH colour: {colour!r} (want \"L C H\" or \"oklch(L C H)\")")
    return tuple(map(float, numbers))


def linear_srgb(l, c, h):
    a, b = c * math.cos(math.radians(h)), c * math.sin(math.radians(h))
    l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s_ = (l - 0.0894841775 * a - 1.2914855480 * b) ** 3
    rgb = (
        4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
        -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
        -0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_,
    )
    return [min(1.0, max(0.0, x)) for x in rgb]


def luminance(lch):
    r, g, b = linear_srgb(*lch)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(fg, bg):
    hi, lo = sorted((luminance(fg), luminance(bg)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def main(args):
    if not args or len(args) % 2:
        sys.exit(__doc__)
    for fg, bg in zip(args[::2], args[1::2]):
        r = ratio(parse(fg), parse(bg))
        print(f"{fg:>20} on {bg:<20} {r:5.2f}{'' if r >= 4.5 else '  below 4.5 (text)'}")


if __name__ == "__main__":
    # Self-check: black on white is 21:1, white on white 1:1.
    assert abs(ratio((0, 0, 0), (1, 0, 0)) - 21) < 0.05 and abs(ratio((1, 0, 0), (1, 0, 0)) - 1) < 1e-9
    assert parse("oklch(0.52 0.19 27 / 0.5)") == parse("0.52 0.19 27") == (0.52, 0.19, 27.0)
    main(sys.argv[1:])
