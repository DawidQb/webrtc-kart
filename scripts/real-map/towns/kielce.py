"""Kielce: where it is, the lap, and what is special about its map."""

import numpy as np

ORIGIN = 50.8716, 20.6312  # the Rynek
BASE = 250.0  # metres above sea level at y = 0
SEED = 1761

# --- sources (west, south, east, north) ---
MAP_BOX = 20.56, 50.83, 20.73, 50.93
NEAR_BOX = 20.54, 50.81, 20.75, 50.95
FAR_BOX = 19.9, 50.5, 21.4, 51.25
NEAR_LIMITS = 20.545, 50.815, 20.745, 50.945  # inside this the fine heights are good
UTM = 32634
SATELLITE_TILE = "34/U/DB"
SATELLITE_SCENE = "2026/8/S2B_34UDB_20260814_0_L2A"  # a cloudless summer day
SATELLITE_DAY = "20260814"

# --- the lap ---
STREETS = -1000, -2100, 2100, 400
# 'p' = go straight to the point, 's' = follow the streets to the point.
WAY = [
    # The Rynek: in from Bodzentynska, past the town hall, out by Duza.
    ("p", 60, -27), ("p", 30, -34), ("p", 8, -30), ("p", -5, -14), ("p", -4, 6), ("p", 8, 26),
    ("p", 22, 42), ("p", 26, 58), ("p", 12, 77),
    # Sienkiewicza, all the way down to the railway station.
    ("s", -40, 129), ("p", -62, 141), ("p", -84, 132), ("s", -270, 27), ("s", -390, -32), ("s", -812, -244),
    # Zelazna and round the bus station.
    ("p", -827, -262), ("p", -824, -290), ("p", -808, -330), ("p", -784, -380), ("p", -766, -430),
    ("p", -752, -480), ("p", -736, -512), ("p", -712, -530), ("p", -682, -534), ("p", -652, -527),
    ("p", -628, -510), ("p", -611, -486), ("p", -602, -458), ("p", -599, -428), ("p", -600, -390),
    ("p", -596, -358), ("p", -575, -343), ("s", -500, -357),
    # Czarnowska, the Herling roundabout, IX Wiekow Kielc.
    ("p", -430, -376), ("p", -405, -370), ("p", -384, -360), ("p", -360, -362), ("p", -300, -355),
    ("p", -144, -326), ("p", -72, -310), ("p", 40, -290), ("p", 125, -274), ("p", 152, -272), ("p", 170, -290), ("p", 179, -325),
    # Warszawska, from Galeria Korona to Szydlowek.
    ("s", 600, -1240), ("p", 775, -1550), ("s", 955, -1893), ("p", 975, -1918), ("p", 1000, -1917),
    # Slonecze Wzgorze: Orzeszkowej from end to end.
    ("s", 1215, -1830), ("p", 1240, -1836), ("s", 1262, -1885), ("p", 1280, -1897), ("p", 1300, -1897),
    ("s", 1700, -1657), ("s", 1870, -1583), ("p", 1880, -1572), ("p", 1872, -1558),
    # Al. Solidarnosci, past Galeria Echo.
    ("s", 1850, -1535), ("p", 1750, -1423), ("p", 1627, -1308), ("p", 1408, -1094), ("p", 1381, -1065),
    ("p", 1319, -1004), ("p", 1277, -954), ("p", 1196, -858), ("p", 1065, -700), ("s", 668, -40),
    # Back west: IX Wiekow Kielc, Starodomaszowska, Bodzentynska.
    ("p", 658, -18), ("p", 635, -34), ("s", 540, -88), ("p", 510, -116), ("p", 490, -98), ("p", 470, -80),
    ("s", 420, -63), ("s", 110, -22), ("p", 85, -23),
]
PLACES = {
    "rynekTo": (26, 58), "sienkiewicza": (-62, 141), "artystowFrom": (-215, 57), "artystow": (-272, 28),
    "bridgeFrom": (-318, 4), "bridgeTo": (-386, -30), "paderewskiego": (-505, -89), "stationSquare": (-812, -244),
    "zelazna": (-824, -290), "busFrom": (-750, -484), "busNorth": (-682, -534), "busTo": (-600, -390),
    "czarnowska": (-575, -343), "rondoFrom": (-430, -376), "rondoTo": (-345, -362), "silnicaFrom": (-318, -360),
    "silnicaTo": (-262, -348), "nowySwiat": (-90, -318), "warszawska": (178, -330), "koronaTo": (262, -640),
    "tysiaclecia": (380, -865), "politechnika": (520, -1130), "s74": (660, -1390), "szydlowek": (975, -1918),
    "zapolskiej": (1240, -1836), "orzeszkowej": (1300, -1897), "school": (1540, -1745), "orzeszkowejTo": (1870, -1583),
    "solidarnosci": (1740, -1420), "echoFrom": (1330, -1015), "echoTo": (1140, -800), "ixWiekow": (635, -34),
    "bodzentynska": (420, -63), "rynekFrom": (110, -22),
}
# "clear" is the height of the deck above the water, "arch" how much the middle is raised.
BRIDGES = {
    "sienkiewicza": {"ends": ((-318, 4), (-386, -30)), "clear": 3.4, "arch": 0.2},
    "ixWiekow": {"ends": ((-318, -360), (-262, -348)), "clear": 3.4, "arch": 0},
}
LEVEL_CROSSINGS = []

# --- land and water ---
CORE = -1080, -2190, 2144, 423, 13  # x0, z0, x1, z1, step
OUTER = -2570, -3920, 60, 104  # x0, z0, step, points
# The Silnica, from the Zalew Kielecki down to the Kadzielnia: x, z, level.
RIVER = [
    (30, -1700, 264.6), (-89, -1315, 262.0), (-70, -900, 260.2), (-234, -451, 258.6), (-347, -148, 257.2),
    (-475, 210, 256.0), (-726, 549, 254.6), (-1070, 878, 252.8), (-1500, 1400, 250.0),
]
LAKE = 266.0
ROOFS = 5.0  # how far the heights are smoothed: the surface model has roofs in it (pixels)
ROAD_SMOOTH = 45  # and the road along the lap (m)
PAINT = 330, 130  # streets and grounds are drawn this far from the lap, paths this far (m)


def side_valley(x, z, level):
    return level


# --- buildings ---
BUILDINGS = -1900, -2900, 2900, 1200
DETAIL = 0.8, 30  # ground: simplified to (m), smallest area (m2)
REACH = 800  # how far from the lap
HAND = [
    "Dworzec autobusowy", "Galeria Korona", "Galeria Echo", "Parking Galeria Echo", "Kościół pw. Świętego Krzyża",
    "Dworzec PKP Kielce Główne", "Pałac Biskupów Krakowskich", "Dzwonnica", "Dawna Synagoga",
    "Bazylika Katedralna Wniebowzięcia Najświętszej Maryi Panny",
]
OUTLINES = ["Galeria Korona", "Galeria Echo", "Dawna Synagoga"]  # whose exact outlines the game needs
# The same, by a point inside the footprint.
HAND_AT = {"Ratusz": (-30, -30), "Dach dworca": (-705, -462), "Peron A": (-618, -450), "Peron B": (-636, -404)}
CENTRE = [
    (-850, -330), (-740, -340), (-600, -300), (-330, -230), (-180, -260), (100, -260), (330, -150), (440, -60),
    (400, 350), (-150, 380), (-330, 240), (-560, 120), (-860, -170),
]
GATE = None
PALACE = "-"


def by_hand(name, g):
    return True


def kind(r, guess, area, x, z):
    """What a building is – or None for the kiosks and sheds that the 2020 rebuilding removed."""
    if guess in ("house", "shed") and (
        np.hypot(x + 672, z + 461) < 85 and z > -500 or np.hypot(x + 850, z + 280) < 45
    ):
        return None
    if r["class"] == "roof":
        return None  # platform canopies and the like
    if r["class"] in ("university", "college", "hotel", "dormitory", "courthouse"):
        return "public"
    if guess == "tenement" and area > 1500:
        return "public"
    return guess


def floors(r, kind, x, z, length, width, guess):
    """The blocks of the big estates are taller than the map says when it says nothing."""
    if r["num_floors"] or r["height"]:
        return guess
    if kind == "tenement" and -900 < x < 120 and -160 < z < 260:
        # Sienkiewicza and its side streets: mostly three storeys, some four.
        return 2 if length * width < 110 else (3, 3, 4, 2, 3)[int(abs(x * 3 + z)) % 5]
    if kind != "block":
        return guess
    if x > 1230 and z < -1450 or 900 < x < 1500 and z < -1900:
        return 11 if length < width * 1.9 else 5
    if x > 480 and z < -1150 and length < width * 1.7:
        return 11
    return guess


def smallest(dist):
    return 14 if dist < 60 else 45 if dist < 250 else 130


# --- trees ---
# Nothing grows here: the bus station and its forecourt, the pillars on Plac
# Artystow, and the plaza of Galeria Korona (thinned out, so that it can be seen from the road).
OPEN = [(-672, -461, 57), (-722, -410, 18), (-277, 57, 9), (-281, 66, 9), (-285, 75, 9),
        (228, -468, 32), (254, -471, 14), (226, -425, 18), (232, -512, 20)]
# Trees mapped one by one: how far from the lap, and their kinds (as in build.py).
MAPPED = 320, [3, 0, 4, 0, 5, 3, 0]
AVENUES = []
PARKS = [(-450, 200), (330, -140)]
TREES = -1600, -2700, 2700, 1000, 300000, 470  # x0, z0, x1, z1, tries, reach
CONIFERS_ABOVE = 330

# --- the horizon ---
EYE = 500.0, -900.0, 45
PEAKS = {
    "lysica": (50.89083, 20.89889, 614), "lysaGora": (50.85944, 21.05306, 595), "telegraf": (50.83389, 20.63833, 406),
    "radostowa": (50.92500, 20.84000, 451), "karczowka": (50.86139, 20.59528, 340),
}
