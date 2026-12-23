"""Zywiec: where it is, the lap, and what is special about its map."""

ORIGIN = 49.6885, 19.2030  # the Rynek
BASE = 340.0  # metres above sea level at y = 0
SEED = 1268

# --- sources (west, south, east, north) ---
MAP_BOX = 19.14, 49.63, 19.27, 49.735
NEAR_BOX = 19.12, 49.61, 19.29, 49.75
FAR_BOX = 18.6, 49.35, 19.85, 49.95
NEAR_LIMITS = 19.125, 49.615, 19.285, 49.745  # inside this the fine heights are good
UTM = 32634
SATELLITE_TILE = "34/U/CA"
SATELLITE_SCENE = "2026/8/S2C_34UCA_20260809_0_L2A"  # a cloudless summer day
SATELLITE_DAY = "20260809"

# --- the lap ---
STREETS = -700, -400, 1300, 1900
# 'p' = go straight to the point, 's' = follow the streets to the point.
WAY = [
    # Rynek: up the west side, round the square, out by the south-east corner.
    ("p", -21, -62), ("p", -19, -78), ("p", -9, -91), ("p", 6, -92), ("p", 18, -82),
    ("p", 25, -62), ("p", 32, -40), ("p", 39, -22), ("p", 44, 4), ("p", 45, 26),
    ("p", 34, 42), ("p", 23, 54), ("p", 20, 68),
    # Komorowskich to the roundabout, Kopernika to the bridge.
    ("s", 38, 110), ("s", 348, 868), ("s", 452, 963),
    ("p", 468, 997), ("p", 492, 1000), ("s", 890, 1225),
    # Most Sporyski, Sporysz: Sporyska, Podgorska, Poprzeczna, Wspolna, Grojec.
    ("s", 800, 1340), ("s", 740, 1440), ("s", 741, 1610), ("s", 685, 1620), ("s", 590, 1490),
    ("s", 712, 1376), ("s", 395, 1420), ("s", 80, 1240), ("s", -24, 1120), ("s", -119, 1002),
    # Past the amphitheatre, over the footbridge, across the railway into the park.
    ("s", -173, 853), ("s", -103, 792), ("s", -128, 752), ("s", -104, 722),
    ("p", -78, 712), ("p", -40, 712), ("p", 0, 722), ("s", 88, 688),
    # Aleja Lipowa, the pond, the castle garden, the gate, Kosciuszki.
    ("s", 25, 290), ("s", 2, 241), ("s", -108, 200), ("p", -128, 190), ("p", -150, 172),
    ("s", -222, 122), ("s", -166, 35), ("s", -136, 31), ("p", -130, 20), ("p", -129, 0),
    ("p", -118, -13), ("p", -92, -12), ("s", -40, -19), ("p", -28, -24), ("p", -23, -40),
]
PLACES = {
    "rynekTo": (39, -22), "komorowskich": (20, 68), "witosa": (348, 868), "rondo": (468, 992),
    "kopernika": (500, 1003), "railSporysz": (893, 1246), "bridgeFrom": (868, 1284),
    "bridgeTo": (782, 1367), "sporyskaTo": (741, 1600), "grojec": (680, 1378),
    "climbFrom": (400, 1418), "climbTo": (80, 1240), "amfiteatr": (-105, 1075),
    "footFrom": (-176, 856), "footTo": (-101, 790),
    "railPark": (-114, 733), "witosaPark": (-92, 712), "aleja": (88, 660), "alejaTo": (30, 310),
    "pond": (-100, 201), "castleGarden": (-216, 126), "gateFrom": (-157, 32), "gateTo": (-136, 30),
    "kosciuszki": (-118, -13), "rynekFrom": (-36, -22),
}
# "clear" is the height of the deck above the water, "arch" how much the middle is raised.
BRIDGES = {
    "sporyski": {"ends": ((868, 1284), (782, 1367)), "clear": 6.4, "arch": 0},
    "footbridge": {"ends": ((-101, 790), (-176, 856)), "clear": 4.6, "arch": 0.5},
}
LEVEL_CROSSINGS = [(894, 1244), (-113, 733)]

# --- land and water ---
CORE = -640, -480, 1260, 1980, 10  # x0, z0, x1, z1, step
OUTER = -2700, -2400, 60, 104  # x0, z0, step, points
# The Koszarawa falls about 4 m per km, from beyond Sporysz to the lake: x, z, level.
RIVER = [
    (-900, -1500, 342.3), (-560, -300, 343.4), (-448, 420, 344.6), (-137, 820, 346.2),
    (815, 1330, 350.6), (1700, 1950, 354.8), (2700, 2100, 360.0),
]
LAKE = 342.3
ROOFS = 2.2  # how far the heights are smoothed: the surface model has roofs in it (pixels)
ROAD_SMOOTH = 20  # and the road along the lap (m)
PAINT = 9999, 9999  # streets and grounds are drawn this far from the lap, paths this far (m)


def side_valley(x, z, level):
    # The Sola above the confluence climbs the other valley.
    return 344.9 + (z - 640) * 0.0042 if x < -250 and z > 640 else level


# --- buildings ---
BUILDINGS = -1500, -1300, 2300, 2900
DETAIL = 0.4, 12  # ground: simplified to (m), smallest area (m2)
REACH = 1250  # how far from the lap
HAND = [
    "Urząd Miejski w Żywcu", "Konkatedra Narodzenia Najświętszej Maryi Panny", "Dzwonnica",
    "Stary Zamek w Żywcu", "Domek Chiński", "Amfiteatr",
]
OUTLINES = []  # whose exact outlines the game needs
HAND_AT = {}  # the same, by a point inside the footprint
CENTRE = [(-420, -420), (260, -420), (260, 60), (200, 420), (330, 640), (300, 700), (60, 140), (-330, 160), (-420, 60)]
GATE = -160, 20, -132, 42  # the castle wing the road goes through
PALACE = "Pałac Habsburgów w Żywcu"


def by_hand(name, g):
    return name != "Dzwonnica" or g.centroid.x < 200


def kind(r, guess, area, x, z):
    return guess


def floors(r, kind, x, z, length, width, guess):
    return guess


def smallest(dist):
    return 14 if dist < 150 else 40


# --- trees ---
OPEN = [(-351, 1261, 16)]  # nothing grows here: the papal cross on Maly Grojec
MAPPED = 9999, [3]  # trees mapped one by one: how far from the lap, and their kinds
AVENUES = [((100, 700), (20, 275), 9, 4)]  # Aleja Lipowa, the lime avenue
PARKS = [(0, 450)]
TREES = -2000, -1500, 3040, 3540, 260000, 1500  # x0, z0, x1, z1, tries, reach
CONIFERS_ABOVE = 395

# --- the horizon ---
EYE = 330.0, 760.0, 16
PEAKS = {
    "skrzyczne": (49.68444, 19.03028, 1257), "zar": (49.78722, 19.22861, 761),
    "babia": (49.57333, 19.52944, 1725), "pilsko": (49.52806, 19.31611, 1557),
    "romanka": (49.56389, 19.24361, 1366),
}
