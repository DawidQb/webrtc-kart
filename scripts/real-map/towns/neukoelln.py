"""Berlin-Neukoelln: where it is, the lap, and what is special about its map."""

ORIGIN = 52.4868, 13.4246  # Hermannplatz
BASE = 30.0  # metres above sea level at y = 0
SEED = 1360

# --- sources (west, south, east, north) ---
MAP_BOX = 13.365, 52.445, 13.495, 52.52
NEAR_BOX = 13.33, 52.42, 13.53, 52.55
FAR_BOX = 12.6, 52.1, 14.2, 52.85
NEAR_LIMITS = 13.335, 52.425, 13.525, 52.545  # inside this the fine heights are good
UTM = 32633
SATELLITE_TILE = "33/U/UU"
SATELLITE_SCENE = "2026/8/S2B_33UUU_20260813_0_L2A"  # a cloudless summer day
SATELLITE_DAY = "20260813"

# --- the lap ---
STREETS = -1400, -350, 1800, 1700
# 'p' = go straight to the point, 's' = follow the streets to the point.
WAY = [
    # Hermannplatz from south to north, the square on the left; then Weserstrasse.
    ("p", 0, 22), ("p", 31, -39), ("p", 58, -92), ("p", 57, -112), ("p", 47, -132), ("p", 47, -150), ("p", 66, -160),
    ("p", 152, -165), ("p", 225, -171), ("p", 276, -170),
    # Reuterplatz, Reuterstrasse, and left at the crossing into Sonnenallee.
    ("p", 296, -158), ("p", 298, -138), ("p", 296, -77), ("p", 295, -10), ("p", 297, 14), ("p", 308, 36), ("p", 339, 60),
    ("p", 403, 98), ("p", 462, 133), ("p", 589, 208), ("p", 654, 256), ("p", 761, 340), ("p", 869, 429),
    ("s", 1200, 700), ("s", 1550, 982),
    # Hertzbergplatz, Hertzbergstrasse, round the east end of Richardplatz.
    ("p", 1582, 1004), ("p", 1589, 1020), ("p", 1584, 1045), ("s", 1553, 1190), ("s", 1524, 1345), ("p", 1528, 1366), ("p", 1533, 1388),
    ("p", 1520, 1405), ("p", 1500, 1411), ("p", 1420, 1425), ("p", 1396, 1418), ("p", 1370, 1411), ("p", 1290, 1412),
    # Karl-Marx-Platz and all of Karl-Marx-Strasse up to the town hall and the Arcaden.
    ("p", 1225, 1421), ("p", 1188, 1437), ("p", 1120, 1478), ("p", 1103, 1484), ("p", 1094, 1472), ("s", 1040, 1290),
    ("s", 945, 1030), ("s", 850, 815), ("s", 700, 640), ("s", 640, 572),
    # Flughafenstrasse up the hill, Hermannstrasse.
    ("p", 620, 557), ("p", 594, 557), ("s", 325, 608), ("p", 100, 650), ("p", 62, 660), ("p", 42, 672), ("p", 40, 700),
    ("s", 60, 790), ("p", 98, 990),
    # Herrfurthstrasse, round the church on Herrfurthplatz, out to the airfield.
    ("p", 103, 1018), ("p", 88, 1033), ("s", -100, 1066), ("p", -122, 1076), ("p", -128, 1098), ("p", -150, 1119),
    ("p", -178, 1123), ("p", -204, 1110), ("p", -220, 1093), ("p", -240, 1091), ("p", -392, 1120),
    ("p", -420, 1132), ("p", -436, 1160),
    # Tempelhofer Feld: the north runway, then the taxiway round the airfield.
    ("p", -450, 1206), ("p", -472, 1234), ("p", -520, 1247), ("p", -790, 1266), ("p", -826, 1248), ("p", -842, 1205),
    ("p", -850, 1140), ("p", -868, 1090), ("p", -905, 1052), ("p", -960, 1015), ("p", -1068, 915), ("p", -1133, 866),
    ("p", -1188, 815), ("p", -1209, 760), ("p", -1204, 690), ("p", -1196, 606), ("p", -1193, 540), ("p", -1184, 503),
    ("p", -1158, 491),
    # Columbiadamm, past the mosque.
    ("p", -1100, 511), ("p", -1000, 548), ("p", -860, 597), ("p", -770, 629), ("p", -735, 636),
    # Hasenheide: the park, then the street back to the square.
    ("p", -712, 620), ("p", -705, 590), ("p", -700, 480), ("p", -712, 380), ("p", -735, 260), ("p", -752, 120),
    ("p", -757, 10), ("p", -745, -70), ("p", -722, -122), ("p", -700, -142), ("p", -670, -143), ("p", -400, -87),
    ("p", -250, -52), ("p", -180, -25), ("p", -70, 32), ("p", -40, 46), ("p", -18, 44),
]
PLACES = {
    "weser": (76, -157), "reuterplatz": (285, -166), "reuterstr": (298, -138), "kreuzung": (300, 25),
    "sonnenallee": (339, 60), "pannier": (403, 98), "fulda": (780, 355), "erk": (1000, 535), "innstr": (1215, 712),
    "hertzberg": (1575, 1002), "richardplatz": (1524, 1345), "schmiede": (1420, 1425), "kmPlatz": (1188, 1437),
    "kms": (1090, 1462), "werbellin": (868, 860), "altePost": (815, 770), "rathaus": (720, 660), "arcaden": (618, 554),
    "flughafen": (585, 555), "hermannstr": (42, 700), "boddin": (56, 775), "herrfurth": (80, 1034),
    "platzFrom": (-122, 1076), "platzTo": (-230, 1090), "feldFrom": (-420, 1132), "runway": (-520, 1247),
    "runwayTo": (-800, 1262), "feldTo": (-1186, 560), "columbia": (-1150, 494), "moschee": (-1000, 548),
    "parkFrom": (-712, 620), "parkTo": (-722, -122), "hasenheide": (-670, -143), "neueWelt": (-250, -52),
}
BRIDGES = {}
LEVEL_CROSSINGS = []
UNDERGROUND = "subway", "unknown"  # railways that nobody sees

# --- land and water ---
CORE = -1330, -320, 1777, 1643, 13  # x0, z0, x1, z1, step
OUTER = -2900, -2470, 60, 104  # x0, z0, step, points
# The Landwehrkanal and the ship canal: x, z, level.
RIVER = [(-1400, -1500, 32.0), (1000, -520, 32.0), (2200, 900, 32.0), (2300, 2200, 32.0)]
LAKE = 32.0
# The surface model has whole blocks of five-storey houses in it: the ground is what is left
# of it in the streets and yards. (window, percentile, blur; in pixels)
STREET_LEVEL = 27, 12, 7
ROOFS = 0
ROAD_SMOOTH = 60
PAINT = 330, 110  # streets and grounds are drawn this far from the lap, paths this far (m)


def side_valley(x, z, level):
    return level


# --- buildings ---
BUILDINGS = -2000, -1200, 2700, 2400
DETAIL = 0.8, 30
TALLEST = 6
REACH = 430  # beyond that the blocks nearby hide everything
HAND = [
    "Galeria", "Rathaus Neukölln", "Genezarethkirche", "Şehitlik-Moschee", "Neukölln Arcaden",
    "Kindl - Zentrum für zeitgenössische Kunst", "Bethlehemskirche",
]
OUTLINES = ["Galeria", "Rathaus Neukölln", "Neukölln Arcaden", "Şehitlik-Moschee"]
# Small pavilions on Hermannplatz, modelled by hand.
PAVILIONS = (-9, 22), (47, -92), (41, -89)
# The corner of Sonnenallee and Reuterstrasse, and the house next to it.
HAND_AT = {"Eckhaus": (316, 8), "Eckhaus Reuterstrasse": (315, -23)}
CENTRE = [(-1250, -900), (2300, -900), (2300, 2000), (-420, 2000), (-420, 760), (-250, 740), (-250, -140), (-1250, -260)]
GATE = None
PALACE = "-"


def by_hand(name, g):
    return True


def kind(r, guess, area, x, z):
    """Five-storey blocks of flats round yards: that is what nearly all of Neukoelln is made of."""
    if r["class"] == "roof" or any(abs(x - u) < 3 and abs(z - v) < 3 for u, v in PAVILIONS):
        return None
    f = r["num_floors"] or 0
    if guess in ("house", "block", "public") and f >= 3 and r["class"] in (None, "residential", "apartments", "house"):
        # The slabs of the Rollberg estate and other post-war blocks.
        return "tenement"
    return guess


def floors(r, kind, x, z, length, width, guess):
    f = r["num_floors"]
    if kind == "tenement":
        if 1180 < x < 1640 and 1290 < z < 1480:
            return min(f or 2, 3)  # the old village round Richardplatz
        return min(f, 6) if f else 5 if length * width > 150 else 3
    return guess


def smallest(dist):
    return 14 if dist < 60 else 45 if dist < 200 else 110


# --- trees ---
# Nothing grows here: the market on Hermannplatz. On the airfield only what is in the map.
# Room to see the mosque, the church on Richardplatz and the fountain, too.
OPEN = [(8, -30, 34), (28, -68, 26), (-10, 5, 20), (-1016, 576, 24), (-1010, 556, 16), (1552, 1398, 15),
        (354, -268, 13), (737, 630, 27)]
MAPPED = 260, [4, 0, 4, 0, 3, 4, 0]
AVENUES = []
PARKS = [(-600, 200), (-420, 250), (-850, 550), (380, -210), (1660, 1040), (930, 1330)]
TREES = -1700, -500, 2000, 1900, 300000, 420
CONIFERS_ABOVE = 900
CONIFERS = 0.03  # of the trees that are not in the map
MEADOWS = ["Tempelhofer Feld"]

# --- the horizon ---
EYE = 200.0, 600.0, 45
PEAKS = {"fernsehturm": (52.52083, 13.40944, 36), "teufelsberg": (52.4975, 13.2411, 120), "mueggelberge": (52.4169, 13.6361, 115)}
