"""Soft Natural, 32 px. Run with Python 3.10+ and Pillow 13. No image inputs."""

from itertools import pairwise
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "public/textures"


def tile():
    return Image.new("RGBA", (32, 32))


def save(image, name):
    image.save(OUT / (name if "/" in name else "block/" + name + ".png"))


def palette(colors):
    return ["#" + color for color in colors.split()]


def gray(value):
    return (value,) * 3


green = palette("304633 425f32 567838 71953f 96af50 c0cc6d")
gold = palette("71522b 936532 b78337 d6a044 ecc361 f9df88")
wood = palette("49372a 6c4933 865d3b a7784b c29661 e7bf83")


def blade(d, x, y, dx, rise, colors, shade=2, width=3):
    """Folded lance, with a lit spine and a darker underside."""
    sign = 1 if dx > 0 else -1
    mid = (x + round(dx * 0.43), y - round(rise * 0.7))
    tip = (x + dx, y - rise)
    d.polygon([(x, y), mid, tip, (mid[0] + sign * width, mid[1] + width - 1), (x + sign, y)], colors[shade])
    d.line([(x, y), mid, tip], colors[shade + 1])
    d.line([mid, (mid[0] + sign, mid[1] - 1)], colors[shade + 2])


def canopy(kind, seed, count, level):
    # Stamp irregularly placed sprays on a torus. No gutters or outer frame.
    rng = Random(seed)
    im = tile()
    for _ in range(count):
        stamp = Image.new("RGBA", (13, 11))
        d = ImageDraw.Draw(stamp)
        x, y = rng.randrange(32), rng.randrange(32)
        a = level + rng.randrange(-22, 23, 4)
        if kind == "oak":
            d.polygon(
                [(1, 3), (4, 1), (8, 2), (8, 4), (10, 4), (9, 7), (7, 7), (6, 9), (3, 7), (3, 5), (1, 5)],
                gray(a - 22),
            )
            d.polygon([(2, 3), (5, 2), (7, 2), (7, 4), (9, 5), (6, 7), (5, 5)], gray(a))
            d.line([(2, 3), (5, 3), (7, 5)], gray(a + 22))
            d.line([(4, 2), (6, 2)], gray(a + 35))
        elif kind == "birch":
            d.polygon([(1, 3), (5, 1), (7, 2), (6, 6), (2, 8)], gray(a - 19))
            d.polygon([(1, 3), (5, 1), (6, 3), (3, 6)], gray(a + 5))
            d.line([(2, 3), (4, 2), (6, 2)], gray(a + 33))
            d.line([(5, 4), (3, 5)], gray(a + 16))
        else:
            d.line([(1, 1), (6, 4), (11, 5)], gray(a - 29), 2)
            for n in range(4):
                u, v = 2 + n * 2, n + 1
                d.line([(u, v), (u + 1, v + 4)], gray(a - 12), 2)
                d.line([(u, v), (u + 4, v + 1)], gray(a + 11))
                d.line([(u, v + 1), (u + 1, v + 3)], gray(a + 23))
        if rng.randrange(2):
            stamp = stamp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        for u in (x, x - 32):
            for v in (y, y - 32):
                im.alpha_composite(stamp, (u, v))
    # Scatter small shadow leaves even across tile edges. Keep the holes
    # distributed: aligned gaps in consecutive blocks show the whole trunk.
    minimum = 5 if kind == "spruce" else 4
    for y in range(32):
        for x in range(32):
            if (
                sum(bool(im.getpixel(((x + i) % 32, (y + j) % 32))[3]) for i in range(4) for j in range(4))
                < minimum
            ):
                for i, j in [(1, 2), (2, 1), (2, 2), (3, 1), (1, 3)]:
                    im.putpixel(((x + i) % 32, (y + j) % 32), gray(level - 36 + 10 * i))
    save(im, kind + "_leaves")


def sapling(kind, colors, shoots):
    im = tile()
    d = ImageDraw.Draw(im)
    birch = kind == "birch"
    bark = palette("564b3b 867968 afa489 d5ccb0 efe8d3") if birch else wood
    d.line([(16, 31), (16, 22), (15, 13), (16, 6)], bark[0], 4)
    d.line([(16, 31), (16, 22), (15, 13), (16, 6)], bark[3], 2)
    d.line([(16, 30), (12, 31)], bark[1])
    d.line([(17, 29), (20, 31)], bark[2])
    if birch:
        for x, y in [(15, 29), (17, 25), (14, 21), (15, 14)]:
            d.line([(x, y), (x + 1, y)], bark[0])
    for i, (x, y) in enumerate(shoots):
        d.line([(16, min(29, y + 7)), (x, y)], wood[1], 2)
        if kind == "spruce":
            for s in [-1, 1]:
                for k in range(1, 4):
                    blade(d, x, y + k, s * (k + 1), -2, colors, 3 - k)
            d.line([(x, y + 1), (x, y - 3)], colors[4], 2)
        else:
            for dx, dy, size in [(-2, 2, 3), (2, 1, 4), (0, -1, 3)]:
                u, v = x + dx, y + dy
                col = 1 + (i + dy) % 2
                if birch:
                    d.polygon([(u - size, v), (u + 2, v - 3), (u + 2, v + 1), (u - 1, v + 3)], colors[col])
                else:
                    d.rounded_rectangle((u - size, v - 2, u + 2, v + 2), 2, colors[col])
                d.line([(u - 2, v), (u, v - 1), (u + 1, v - 1)], colors[col + 2])
                d.point((u, v - 2), colors[5])
    save(im, kind + "_sapling")


def herbs():
    grass = list(map(gray, [90, 128, 159, 186, 211, 236]))
    im = tile()
    d = ImageDraw.Draw(im)
    for x, dx, h, tone in [
        (7, -5, 17, 1),
        (11, 1, 26, 2),
        (21, -2, 29, 2),
        (23, 7, 22, 1),
        (14, -8, 23, 2),
        (4, -4, 10, 2),
        (26, 5, 12, 2),
        (10, -6, 14, 3),
        (18, -2, 20, 3),
        (23, -1, 9, 3),
        (6, 2, 6, 2),
        (14, -5, 9, 1),
        (17, -1, 6, 3),
    ]:
        blade(d, x, 31, dx, h, grass, tone, 3)
    save(im, "tall_grass")
    im = tile()
    d = ImageDraw.Draw(im)
    grass = list(map(gray, [60, 79, 107, 138, 167, 197]))
    for dx, height, count, tone in [
        (-10, 17, 4, 1),
        (11, 20, 4, 1),
        (1, 27, 6, 2),
        (-13, 8, 3, 2),
        (10, 10, 3, 3),
        (-3, 12, 3, 2),
    ]:
        d.line([(16, 31), (16 + dx, 31 - height)], grass[tone + 1], 2)
        for k in range(count):
            t = (k + 1) / (count + 1)
            x, y = round(16 + dx * t), round(31 - height * t)
            for s in [-1, 1]:
                size = round((1 - t) * 4) + 1
                d.line(
                    [(x, y), (x + round(dx * 0.13) + s * size, y - 3 + round(dx * s * 0.22))],
                    grass[tone + (k + s) % 3],
                    2,
                )
    save(im, "fern")
    im = tile()
    d = ImageDraw.Draw(im)
    for points in [
        [(16, 31), (14, 22), (16, 17), (14, 10), (15, 5)],
        [(15, 24), (7, 18), (6, 11), (3, 9)],
        [(15, 19), (21, 13), (22, 8), (25, 6)],
        [(16, 28), (21, 23), (26, 22), (28, 16), (31, 15)],
        [(14, 27), (10, 24), (5, 25), (2, 22)],
        [(14, 13), (10, 11), (9, 7)],
        [(7, 17), (2, 16), (1, 13)],
        [(22, 23), (22, 19), (20, 17)],
        [(23, 22), (29, 24)],
        [(21, 14), (27, 12), (28, 9)],
        [(14, 9), (18, 6), (18, 2)],
    ]:
        for i, (a, b) in enumerate(pairwise(points)):
            d.line([a, b], wood[1], 3 if i == 0 else 2)
            d.line([a, b], wood[3 + i % 2])
        d.point(points[-1], wood[5])
    save(im, "dead_bush")


def flower(name, x, y, petals, outline, blades):
    im = tile()
    d = ImageDraw.Draw(im)
    stem = [(16, 31), (15, 23), (x + 1, 16), (x, y)]
    d.line(stem, green[1], 3)
    d.line(stem, green[3])
    for start, dx, rise in blades:
        blade(d, 16 if start >= 23 else x + 1, start, dx, rise, green, 2, 4)
    for u, v, w, h in outline:
        d.rounded_rectangle((x + u, y + v, x + u + w, y + v + h), 2, petals[1])
        d.rounded_rectangle((x + u, y + v, x + u + w - 1, y + v + h - 2), 1, petals[3])
        d.line([(x + u + 1, y + v), (x + u + w - 2, y + v)], petals[5])
        d.point((x + u + 1, y + v + 1), petals[4])
    heart = palette("30222a 512332 702c2b 703036 d08749") if name == "poppy" else gold
    d.ellipse((x - 3, y - 2, x + 3, y + 3), heart[1])
    d.ellipse((x - 2, y - 2, x + 2, y + 1), heart[3])
    d.line([(x - 1, y - 1), (x, y - 1)], heart[4])
    save(im, name)


def wheat():
    # One fixed root system; the leaf pairs persist under the emerging ears.
    colors = [green] * 5 + [
        palette("525425 787731 95903b bfb24b d5c761 e9de80"),
        palette("67602e 927635 b69443 d1ac51 e2c866 f3da82"),
        gold,
    ]
    for stage, height in enumerate([4, 7, 11, 15, 19, 23, 26, 30]):
        im = tile()
        d = ImageDraw.Draw(im)
        c = colors[stage]
        for i, (x, lean, lag) in enumerate([(5, -2, 5), (12, 1, 1), (19, -1, 0), (26, 2, 3)]):
            y = 32 - max(3, height - lag)
            u = x + lean
            d.line([(x, 31), (x, max(y, 23)), (u, y)], c[2], 2)
            for k in range(1 + min(stage, 3)):
                s = 1 if (k + i) % 2 else -1
                start = 30 - k * 4
                if start > y:
                    blade(d, x, start, s * min(4, stage + 2), min(3 + stage, start - y), c, 1 + k % 2, 2)
            if stage >= 5:
                d.line([(u, y), (u, y + 8)], c[4])
                for k in range(stage - 2):
                    s = 1 if (k + i) % 2 else -1
                    d.line([(u, y + 2 + k), (u + s * 2, y + k)], c[2], 2)
                    d.line([(u, y + 1 + k), (u + s, y + k)], c[4 + k % 2])
        anchor(im, (5, 12, 19, 26), c[1])
        save(im, f"wheat_stage{stage}")


def anchor(im, xs, color):
    d = ImageDraw.Draw(im)
    d.line([(0, 31), (31, 31)], (0, 0, 0, 0))
    for x in xs:
        d.line([(x - 1, 31), (x, 31)], color)


def roots(name, carrot):
    im = tile()
    d = ImageDraw.Draw(im)
    for stage in range(4):
        for i, x in enumerate([7, 16, 25]):
            u = x + [-1, 1, 1][i]
            y = (26 if carrot else 27) - [4, 6, 4][i] * stage + abs(i - 1)
            if stage == 0:
                d.line([(x, 31), (x, 28)], green[1], 2)
            d.line([(x, 29), (u, y)], green[2], 2)
            for s in [-1, 1]:
                if carrot:
                    for k in range(1 + stage):
                        blade(
                            d,
                            u,
                            y + 3 * k + 2,
                            s * (2 + (stage + i + k) % 3),
                            3 + (s == 1),
                            green,
                            1 + (k + i + stage) % 3,
                            2,
                        )
                else:
                    a, b = u + s * (2 + stage), y + stage + (i + s) % 3
                    if stage:
                        d.ellipse((a - 2, b - 2, a + 2, b + 2), green[1 + i % 2])
                        d.line([(a - 1, b), (a, b - 1), (a + 1, b - 1)], green[4])
                        d.line([(u, b + 2), (a, b)], green[3])
                    d.ellipse((u - 2, y - 2, u + 2, y + 1), green[3])
                    d.line([(u - 1, y - 1), (u, y - 1)], green[5])
            if stage == 3:
                c = (
                    palette("873920 bc5924 ed8127 ffb447")
                    if carrot
                    else palette("84512b a76d39 d09b53 f2c77c")
                )
                d.rounded_rectangle((x - 3, 26, x + 2, 30), 2, c[1])
                d.line([(x - 2, 28), (x + 1, 28)], c[2], 2)
                d.line([(x - 1, 26), (x, 26)], c[3])
                if carrot:
                    d.line([(x, 26), (x, 23)], green[2], 2)
                else:
                    d.line([(x + 2, 27), (x + 3, 29)], c[2], 2)
                    d.ellipse((u - 2, y - 2, u + 2, y + 1), "#bd98bd")
                    d.line([(u - 1, y - 2), (u + 1, y - 2)], "#f8ede1")
                    d.point((u, y), gold[4])
        anchor(im, (7, 16, 25), green[1])
        save(im, f"{name}_stage{stage}")


def vine(name, c, s):
    im = tile()
    d = ImageDraw.Draw(im)
    d.line([(16, 31), (16, 23), (16 + 2 * s, 17), (16 - s, 9), (16 + s, 3)], c[1], 3)
    d.line([(16, 31), (16, 23), (16 + 2 * s, 17), (16 - s, 9), (16 + s, 3)], c[3])
    for y, dx in [(24, -8), (19, 9), (12, -6), (8, 6)]:
        blade(d, 16, y, dx * s, 7, c, 2, 4)
    d.line([(16 + s, 4), (16 + 4 * s, 2), (16 + 5 * s, 4)], gold[4], 2)
    save(im, name + "_stem")
    im = tile()
    d = ImageDraw.Draw(im)
    path = [(1, 31), (3, 21), (9, 13), (17, 11), (25, 15 + s * 2), (31, 15 + s * 2)]
    d.line(path, c[1], 5)
    d.line(path, c[3], 3)
    d.line(path, c[4])
    blade(d, 6, 18, -6, 12, c, 2, 4)
    blade(d, 12, 13, 9 + s, 10, c, 2, 5)
    blade(d, 5, 22, 11, 4 + s, c, 1, 4)
    save(im, "attached_" + name + "_stem")


def cane():
    c = palette("41612e 598034 79a344 9fc850 c3da68 e5ee95")
    im = tile()
    d = ImageDraw.Draw(im)
    # Each tile carries two individually shaded stalks. Leave both edge
    # rows free of leaves and joints, including the two guard rows for mips.
    for x, y, dx, h, tone in [
        (9, 28, -9, 11, 1),
        (9, 14, -9, 11, 2),
        (9, 14, 7, 9, 1),
        (22, 24, 9, 13, 2),
        (22, 24, -9, 8, 1),
        (22, 10, 8, 7, 2),
    ]:
        blade(d, x, y, dx, h, c, tone, 3)
    for start, nodes in [(7, (13, 27)), (20, (9, 23))]:
        for x, tone in enumerate([1, 3, 4, 3, 2], start):
            d.line([(x, 0), (x, 31)], c[tone])
            for y in nodes:
                for j, delta in enumerate([-1, 1, 0, -1]):
                    d.point((x, y + j - 1), c[tone + delta])
    for x, y, h in [(10, 4, 5), (8, 18, 4), (23, 14, 3), (21, 3, 2)]:
        d.line([(x, y), (x, y + h)], c[4 if x in (10, 23) else 2])
    save(im, "sugar_cane")
    im = tile()
    d = ImageDraw.Draw(im)
    for x, y, dx, h in [(14, 19, -10, 14), (16, 16, 2, 15), (19, 19, 11, 6), (13, 24, -12, 8)]:
        blade(d, x, y, dx, h, c, 2, 4)
    for x, y, length in [(2, 24, 18), (13, 29, 19), (7, 27, 24)]:
        for j in range(length):
            u, v = x + j // 2, y - j
            for k, tone in enumerate([0, 2, 4, 3, 2, 1, 0]):
                band = (j + k // 2) % 9
                d.point((u + k, v), c[1 if band == 1 else 4 if band == 2 else tone])
        d.ellipse((u, v - 1, u + 6, v + 2), c[0])
        d.line([(u + 1, v), (u + 5, v + 1)], c[5], 2)
    d.line([(5, 20), (20, 26)], wood[1], 4)
    d.line([(5, 19), (20, 25)], gold[4], 2)
    d.line([(6, 22), (19, 27)], wood[4])
    save(im, "item/sugar_cane.png")


def cactus():
    c = palette("375329 4e7035 64853e 7c9c49 96ac50 b5c869")
    im = tile()
    d = ImageDraw.Draw(im)
    for x in range(32):
        d.line([(x, 0), (x, 31)], c[[1, 2, 3, 4, 4, 3, 2, 1][x % 8]])
    for x in range(3, 32, 8):
        for y in range(3 + (x // 8 % 2) * 4, 32, 10):
            d.line([(x - 1, y + 2), (x + 1, y)], c[0], 2)
            d.line([(x, y), (x + 1, y - 1)], wood[5])
            d.line([(x - 1, y - 1), (x, y)], c[5])
            d.line([(x + 1, y + 4), (x + 1, y + 6)], c[3])
    save(im, "cactus")
    for i, a in enumerate([0, 1, 3, 5, 8, 10, 12, 14]):
        d.rounded_rectangle((a, a, 31 - a, 31 - a), min(6, a), c[[1, 2, 3, 4, 3, 4, 5, 3][i]])
    for x, y in [(4, 5), (15, 3), (27, 5), (4, 15), (27, 16), (5, 26), (16, 27), (26, 25)]:
        d.line([(x - 1, y + 1), (x + 1, y)], c[1], 2)
        d.point((x, y - 1), wood[5])
    save(im, "cactus_top")


if __name__ == "__main__":
    canopy("oak", 67, 21, 114)
    canopy("birch", 18, 31, 152)
    canopy("spruce", 109, 23, 121)
    sapling("oak", green, [(8, 19), (23, 17), (10, 11), (19, 7), (15, 10)])
    sapling(
        "birch",
        palette("475d30 638238 829e41 9ab84d b7ce63 d6e494"),
        [(11, 20), (23, 16), (11, 11), (20, 10), (15, 5)],
    )
    sapling(
        "spruce",
        palette("243d34 325644 406c50 54845c 72a369 9ebc77"),
        [(8, 21), (24, 21), (16, 20), (11, 15), (21, 15), (14, 10), (18, 9), (16, 4)],
    )
    herbs()
    flower(
        "poppy",
        16,
        10,
        palette("72282b 962f29 b53629 d74932 ec6241 ff8660"),
        [(-8, -5, 8, 9), (0, -6, 8, 9), (-4, -8, 7, 7), (-7, 0, 7, 6), (1, -1, 6, 6)],
        [(28, -9, 7), (23, 10, 6), (30, 7, 3)],
    )
    flower(
        "dandelion",
        16,
        13,
        palette("b36d24 d49322 e8b32d f3cf36 ffdf54 fff38a"),
        [(u, v, 4, 6) for u, v in [(-8, -2), (-6, -5), (-3, -6), (1, -5), (4, -3), (-5, 0), (0, 0)]],
        [(31, -12, 6), (31, 10, 5), (28, -8, 9), (28, 6, 8)],
    )
    flower(
        "oxeye_daisy",
        16,
        10,
        palette("958c7c bfb8a4 dcd7bc f5f1dc fffbea fffff8"),
        [
            (-2, -8, 4, 7),
            (-7, -6, 4, 6),
            (3, -6, 4, 6),
            (-9, -1, 7, 4),
            (2, -1, 7, 4),
            (-6, 3, 4, 5),
            (3, 3, 4, 5),
            (-2, 2, 4, 7),
        ],
        [(30, -9, 6), (26, 9, 6)],
    )
    wheat()
    roots("carrots", True)
    roots("potatoes", False)
    vine("melon", green, 1)
    vine("pumpkin", palette("4d4d2a 69642c 888236 aaa047 c1b550 e3ca63"), -1)
    cane()
    cactus()
