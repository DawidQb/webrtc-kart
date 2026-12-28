"""What the pack of Kielce High-Res is made of: materials, leaves, the sky, and photographs."""

SKY = "kloofendal_38d_partly_cloudy_puresky"

# Surfaces of buildings and small things: one layer each of the texture array, in this order (the
# same as in src/tracks/kielce-hd/materials.ts). `tint`: brought to a neutral grey of this
# brightness, for the game to colour; without it the material keeps its own colours. `size`: how
# many metres the picture shows.
MATERIALS = {
    "plaster": {"from": "white_stucco_02", "size": 1.8, "tint": 0.86},
    "worn": {"from": "plastered_wall", "size": 2.0, "tint": 0.82},
    "tiles": {"from": "clay_roof_tiles_03", "size": 2.6, "tint": 0.72},
    "slate": {"from": "grey_roof_tiles_02", "size": 1.5, "tint": 0.72},
    "sheet": {"from": "box_profile_metal_sheet", "size": 2.0, "tint": 0.8},
    "bitumen": {"from": "bitumen", "size": 6.0, "tint": 0.75},
    "concrete": {"from": "concrete_wall_008", "size": 2.7, "tint": 0.82},
    "brick": {"from": "red_brick_03", "size": 1.0, "tint": 0.7},
    "stone": {"from": "white_sandstone_blocks_02", "size": 2.0, "tint": 0.8},
    "wood": {"from": "weathered_planks", "size": 2.0, "tint": 0.72},
    "bark": {"from": "bark_brown_02", "size": 1.0},
    "gravel": {"from": "gravel_stones", "size": 2.0},
    "grass": {"from": "leafy_grass", "size": 2.0},
    # The ground, twice as sharp: the camera is never far from it.
    "setts": {"from": "cobblestone_pavement", "size": 2.5, "res": "2k", "road": True},
    "fans": {"from": "floor_pattern_02", "size": 1.2, "res": "2k", "road": True},
    "paving": {"from": "concrete_pavement_02", "size": 1.8, "res": "2k", "road": True},
    "asphalt": {"from": "asphalt_pit_lane", "size": 2.0, "res": "2k", "road": True},
    "old": {"from": "asphalt_06", "size": 3.0, "res": "2k", "road": True},
}

# What is behind the shop windows: views into Poly Haven's panoramas of real shops and cafés.
# Panorama: the directions to look in (degrees from its left edge) and how wide the view is.
SHOPS = {
    "witsand_woolshop": [(130, 74), (268, 70), (335, 70)],
    "decor_shop": [(28, 74), (92, 74), (283, 72)],
    "phone_shop": [(262, 72), (6, 66)],
    "comfy_cafe": [(76, 78), (218, 70)],
    "warm_restaurant": [(32, 78)],
    "warm_bar": [(264, 78)],
    "gear_store": [(272, 70)],
}

LEAVES = {
    "shrub_03": {"Diffuse": "col", "Alpha": "alpha", "nor_gl": "nor"},
    "tree_small_02": {"leaves_diff": "col", "leaves_alpha": "alpha", "leaves_nor_gl": "nor"},
    "searsia_lucida": {"Diffuse": "col", "Alpha": "alpha", "nor_gl": "nor"},
    "fir_tree_01": {"twig_diff": "col", "twig_alpha": "alpha", "twig_nor_gl": "nor"},
    "grass_medium_01": {"Diffuse": "col", "Alpha": "alpha"},
    "grass_medium_02": {"Diffuse": "col", "Alpha": "alpha"},
    "grass_bermuda_01": {"Diffuse": "col", "Alpha": "alpha"},
}

_THUMB = "https://upload.wikimedia.org/wikipedia/commons/thumb"


def _photo(path: str, px: int, title: str, author: str, licence: str) -> dict:
    name = path.rsplit("/", 1)[1]
    return {
        "url": f"{_THUMB}/{path}/{px}px-{name}",
        "title": title,
        "author": author,
        "licence": licence,
    }


_JW = "Justynaw14", "CC BY-SA 3.0 pl"
_JW14 = "_%28jw14%29.JPG"

_ZALA = ("Zala", "CC BY-SA 4.0")
PHOTOS = {
    "sienkiewicza44a": _photo(f"b/bd/Dom_na_ul._Sienkiewicza_44_%281%29{_JW14}", 1280, "Dom na ul. Sienkiewicza 44 (1)", *_JW),
    "sienkiewicza44b": _photo(f"f/ff/Dom_na_ul._Sienkiewicza_44_%282%29{_JW14}", 1920, "Dom na ul. Sienkiewicza 44 (2)", *_JW),
    "sienkiewicza44c": _photo(f"6/62/Dom_na_ul._Sienkiewicza_44_%283%29{_JW14}", 1920, "Dom na ul. Sienkiewicza 44 (3)", *_JW),
    "sienkiewicza52": _photo(f"c/c6/Dom_na_ul._Sienkiewicza_52_%281%29{_JW14}", 1280, "Dom na ul. Sienkiewicza 52 (1)", *_JW),
    "artystow": _photo("9/9e/Zabudowa_ul._Sienkiewicza_%281%29_%28jw16%29.JPG", 1920, "Zabudowa ul. Sienkiewicza (1) (jw16)", *_JW),
    "sportowe": _photo(f"b/b0/Zabudowa_ul._Sienkiewicza_%2812%29{_JW14}", 1920, "Zabudowa ul. Sienkiewicza (12)", *_JW),
    "sienkiewicza6": _photo("2/21/Kamienica_ul._Sienkiewicza_nr_6_Kielce.jpg", 3840, "Kamienica ul. Sienkiewicza nr 6 Kielce", "Robert Niedźwiedzki", "CC BY 4.0"),
    "sienkiewicza19": _photo("f/fe/Kielce_-_Sienkiewicza_19_-_15.10.2026_15-04-51.jpg", 1920, "Kielce - Sienkiewicza 19", "Radosław Drożdżewski (User:Zwiadowca21)", "CC BY-SA 4.0"),
    "rynek3": _photo("7/7e/Kielce_Rynek_3_dom_03.jpg", 1920, "Kielce Rynek 3 dom 03", *_ZALA),
    "rynek3left": _photo("a/a1/Kielce_Rynek_3_dom_05.jpg", 1920, "Kielce Rynek 3 dom 05", *_ZALA),
    "rynek5": _photo("3/3f/Kielce_Rynek_5_dom_04.jpg", 1920, "Kielce Rynek 5 dom 04", *_ZALA),
    "rynek10": _photo("2/24/Kielce_Rynek_10_dom_01.jpg", 1920, "Kielce Rynek 10 dom 01", *_ZALA),
    "rynek11": _photo("0/03/Kielce_Rynek_11_dom_01.jpg", 1920, "Kielce Rynek 11 dom 01", *_ZALA),
    "rynek14": _photo("7/7f/Kielce_Rynek_14_dom_02.jpg", 1920, "Kielce Rynek 14 dom 02", *_ZALA),
    "rynek15": _photo("3/3b/Kielce_Rynek_15_dom_01.jpg", 1920, "Kielce Rynek 15 dom 01", *_ZALA),
    "rynek16": _photo("a/af/Kielce_Kamienica_Saskich_01.jpg", 1920, "Kielce Kamienica Saskich 01", *_ZALA),
    "rynek18": _photo("e/e2/Kielce_Kamienica_So%C5%82tyk%C3%B3w_01.jpg", 1920, "Kielce Kamienica Sołtyków 01", *_ZALA),
    "sienkiewicza15": _photo("7/7a/Kielce_Sienkiewicza_15_dom_08.jpg", 1920, "Kielce Sienkiewicza 15 dom 08", *_ZALA),
    "sienkiewicza15side": _photo("a/af/Kielce_Sienkiewicza_15_dom_04.jpg", 1920, "Kielce Sienkiewicza 15 dom 04", *_ZALA),
    "sienkiewicza15corner": _photo("2/21/Kielce_Sienkiewicza_15_dom_02.jpg", 1920, "Kielce Sienkiewicza 15 dom 02", *_ZALA),
    "sienkiewicza30": _photo("1/13/Kielce_Sienkiewicza_30_dom_07.jpg", 1920, "Kielce Sienkiewicza 30 dom 07", *_ZALA),
    "theatre": _photo("8/83/Kielce_Budynek_Teatru_im._Stefana_%C5%BBeromskiego_04.jpg", 1920, "Kielce Budynek Teatru im. Stefana Żeromskiego 04", *_ZALA),
    "theatreside": _photo("8/8e/Kielce_Budynek_Teatru_im._Stefana_%C5%BBeromskiego_02.jpg", 1920, "Kielce Budynek Teatru im. Stefana Żeromskiego 02", *_ZALA),
    "sienkiewicza36": _photo("a/a0/Kielce_Sienkiewicza_36_dom_01.jpg", 1920, "Kielce Sienkiewicza 36 dom 01", *_ZALA),
    "lesna": _photo("b/bc/Kielce_Sienkiewicza_36_dom_04.jpg", 1920, "Kielce Sienkiewicza 36 dom 04", *_ZALA),
    "sienkiewicza38": _photo("d/d6/Kielce_Sienkiewicza_38_dom_01.jpg", 1920, "Kielce Sienkiewicza 38 dom 01", *_ZALA),
    "sienkiewicza38old": _photo("6/62/PL_Kielce_Sienkiewicza_38_dom.jpg", 1920, "PL Kielce Sienkiewicza 38 dom", "Nutaj", "CC BY-SA 3.0 pl"),
    "sienkiewicza40": _photo("8/89/Kielce_Sienkiewicza_40_dom_z_oficyn%C4%85_01.jpg", 1920, "Kielce Sienkiewicza 40 dom z oficyną 01", *_ZALA),
    "sienkiewicza40old": _photo("8/8c/PL_Kielce_Sienkiewicza_40_dom.jpg", 1920, "PL Kielce Sienkiewicza 40 dom", "Nutaj", "CC BY-SA 3.0 pl"),
    "versal": _photo("b/b5/Kielce_Hotel_Versal_05.jpg", 1920, "Kielce Hotel Versal 05", *_ZALA),
    "bank": _photo("6/6a/Kielce_Sienkiewicza_47_Bank_07.jpg", 1280, "Kielce Sienkiewicza 47 Bank 07", *_ZALA),
    "bankside": _photo("5/5c/Bank%2Cul.Sienkiewicza_47_-_Asirek_132.jpg", 1280, "Bank,ul.Sienkiewicza 47 - Asirek 132", "Asirekas", "CC BY-SA 3.0 pl"),
    "bristol": _photo("b/b5/Kielce_Hotel_Bristol_02.jpg", 1920, "Kielce Hotel Bristol 02", *_ZALA),
}

# (Whole fronts in photographs that lend only a part.)
_S38 = [(11.8, 20.3), (81, 30.2), (81, 95.5), (7.3, 89)]
_S40 = [(12.4, 5), (87.5, 8), (91.5, 84), (10, 82)]
_BANK = [(17.9, 29.4), (53.5, -11.8), (51.7, 89.7), (18.2, 83.1)]
_S15 = [(-28.4, -6.2), (98.5, -6.2), (98.5, 61.5), (-28.4, 61.5)]

# House fronts: the photograph, the front's corners in it (% from the top left, clockwise), and
# patches in the straightened picture: what to cover (left, top, right, bottom in %), where to copy
# it from (left, top), whether mirrored, and, if it comes from another photograph, that one and the
# corners there of the whole front.
FRONTS = {
    "rynek3a": ("rynek3left", [(10.4, 29.0), (47.3, 28.7), (47.3, 56.8), (9.0, 57.2)], []),
    "rynek3b": ("rynek3", [(5.4, 20.8), (93.4, 21.6), (93.0, 69.6), (4.2, 70.2)], []),
    "rynek10": ("rynek10", [(18.8, 5.3), (86.0, 5.0), (88.2, 63.0), (16.0, 62.6)], []),
    "rynek11": ("rynek11", [(4.0, 8.6), (95.4, 8.8), (94.6, 58.6), (4.3, 58.8)], [
        ((8.8, 0, 13.4, 52.5), (19.6, 0), False),
    ]),
    "rynek14": ("rynek14", [(16.2, 6.8), (80.4, 6.8), (81.6, 67.6), (12.6, 68.0)], []),
    "rynek15": ("rynek15", [(20.0, 5.0), (82.6, 5.0), (79.6, 59.8), (20.2, 59.2)], [((58.8, 76, 72.6, 100), (26, 76), False)]),
    "rynek16": ("rynek16", [(10.0, 5.6), (89.8, 4.6), (91.0, 56.6), (9.0, 56.4)], [
        ((63, 30, 97, 65.5), (3, 30), True),
        ((71.6, 72.6, 76.8, 93), (36.8, 72.6), False),
        ((71.6, 64.5, 76.8, 73), (18.5, 64.5), False),
    ]),
    "rynek18": ("rynek18", [(15.6, 25.4), (56.8, 11.2), (56.0, 71.4), (16.2, 63.4)], []),
    "rynek5": ("rynek5", [(5.6, 13.2), (92.0, 12.0), (91.6, 57.6), (4.6, 57.2)], []),
    "bristol": ("bristol", [(24.4, 4.4), (79.4, 3.4), (80.0, 60.4), (23.0, 59.4)], [((57, 7, 67.8, 72.5), (68.4, 7), False)]),
    "sienkiewicza44": ("sienkiewicza44b", [(0.5, 17.0), (86.0, 5.4), (91.0, 82.0), (0.5, 78.0)], [((61.6, 72.5, 70, 100), (19.6, 72.5), False)]),
    "sienkiewicza15": ("sienkiewicza15", [(0, 10), (93.6, 10), (93.6, 56.5), (0, 57)], [
        ((53.6, 14, 60.4, 61), (67.2, 14), False),
        ((55.6, 61, 58.8, 100), (83.2, 61), False),
    ]),
    # Its corner with the bay, and what of it stands in Duża.
    "sienkiewicza15b": ("sienkiewicza15side", _S15, [
        ((0, 0, 23, 100), (0, 0), False, "sienkiewicza15corner", [(33, 2), (174.3, 2), (174.3, 73.3), (33, 73.3)]),
        ((65.2, 73.2, 74, 81.3), (81, 77.3), False),
    ]),
    "sienkiewicza30": ("sienkiewicza30", [(4.6, 3.6), (96.3, 4.2), (96.5, 58.5), (7.2, 63)], [
        ((32.2, 24, 35.8, 100), (52.4, 24), False),
        # (A sign with somebody on it: the glass under it goes on.)
        ((28, 72, 37.3, 79.4), (28, 81.9), False),
    ]),
    "teatr": ("theatre", [(17, 4.5), (83, 4.5), (95.3, 63.5), (3.5, 63.5)], []),
    "teatrb": ("theatreside", [(17.5, 4), (103, 6), (106, 90.5), (3, 89.5)], [
        ((79, 0, 103, 100), (59, 0), False),
        ((74, 63, 103, 100), (41, 63), False),
        ((20.3, 28, 27, 57), (13.6, 28), True),
        ((23.5, 57, 27.5, 67.5), (28, 57), False),
        ((10.5, 66, 30, 100), (47.5, 66), False),
    ]),
    "sienkiewicza36": ("sienkiewicza36", [(10.4, 9.5), (87.3, 7), (87.3, 75), (8.4, 77)], [
        ((0, 0, 19.5, 63.5), (30.2, 0), False),
        ((5.5, 63.5, 9, 71.3), (18.3, 63.5), False),
        ((9, 63.5, 12.5, 71.3), (18.3, 63.5), False),
        ((4.5, 71, 15, 100), (35.5, 71), False),
        ((50.5, 72.5, 58, 82.5), (50.5, 82.5), False),
        ((82, 60, 97, 100), (63.5, 60), False),
        ((86.3, 74, 93.5, 79), (86.3, 80), False),
        ((95.5, 57, 101, 100), (78, 57), False),
    ]),
    "lesna18": ("lesna", [(7, 1.6), (80.5, 1.6), (81.2, 58.5), (6.4, 58.5)], [
        ((0, 73, 5, 87), (18, 73), False),
        # (Somebody mirrored in the glass.)
        ((57.2, 75.8, 62, 90), (65.8, 75.8), False),
    ]),
    "sienkiewicza38": ("sienkiewicza38", [(16.7, 14.8), (89, 14.8), (89.2, 79.5), (15, 80.5)], [
        ((27, 0, 36.6, 66), (62, 0), False),
        ((35.5, 0, 45.5, 67), (53.1, 0), True),
        ((44.6, 20, 54.4, 62), (61.1, 20), False),
        ((11, 24, 27.5, 38), (71.1, 24), True),
        ((10.5, 57, 26.5, 67), (71.6, 27.3), True),
        ((0, 62.6, 9.7, 69.6), (26.9, 62.6), False),
        ((9.4, 63.8, 15, 69.6), (22, 63.8), True),
        ((70, 36, 98.6, 69), (0, 36), True),
        ((86, 9, 98.6, 37), (0, 9), True),
        ((16.8, 69, 44.3, 100), (16.8, 69), False, "sienkiewicza38old", _S38),
        ((29.6, 77, 36, 97), (17.2, 77), False),
        ((0, 69, 5, 100), (37.5, 69), False),
        ((3.2, 69, 17.6, 100), (26.6, 69), False),
        ((15.5, 69.5, 27, 75), (28, 69.5), False),
        ((54.3, 66.5, 98.6, 100), (0, 66.5), True),
        ((97, 5, 101, 100), (0, 5), True),
    ]),
    "sienkiewicza40": ("sienkiewicza40", [(10.7, 2), (91.5, 2), (93.5, 82), (9, 82.5)], [
        ((16.6, 64.3, 27.9, 71.5), (73.6, 64.3), False, "sienkiewicza40old", _S40),
        ((49.2, 0, 98.4, 71), (0, 0), True),
        # (Trees hide its shops at both ends: there is the one beside them again.)
        ((0, 70.5, 12, 100), (60, 70.5), False, "sienkiewicza40old", _S40),
        *[((x, 70.5, x + 5, 77.5), (62.2, 70.5), False, "sienkiewicza40old", _S40) for x in (0, 11)],
        *[((x, 76.5, x + 3.2, 100), (26.1, 76.5), False) for x in (0, 11.4, 13.4)],
        ((58.6, 70.5, 98.4, 100), (0, 70.5), True),
        *[((x, 70.5, x + 9.4, 100), (62, 70.5), False, "sienkiewicza40old", _S40) for x in (2.6, 60.4, 72.6)],
        ((97.6, 5, 101, 100), (0, 5), True),
    ]),
    "versal": ("versal", [(15.7, 18.4), (81, 16.9), (82.9, 64.5), (13.3, 62.5)], [
        ((9, 0, 13, 10.5), (14, 0), False),
        ((0.3, 10, 14.5, 67), (37.3, 10), False),
        ((12.5, 10, 24.9, 67), (37.3, 10), False),
        ((7.3, 66, 12.8, 100), (20.9, 66), False),
        ((88.4, 12, 97, 66.5), (39.2, 12), False),
        ((96.7, 0, 101, 67), (0, 0), True),
    ]),
    "bank": ("bank", [(23.4, 3), (84.8, 3), (85, 58.8), (22.9, 59.2)], [
        ((0, 62.3, 100, 100), (0, 62.3), False, "bankside", _BANK, "its light"),
        ((97.4, 29.5, 101, 60), (71.6, 29.5), False),
        ((58, 57.5, 100, 100), (58, 57.5), False, "bankside", _BANK),
        ((46.4, 62.5, 58.6, 100), (34, 62.5), False),
        *[((x, 84, x + 10.5, 100), (31, 84), False) for x in (0, 10, 20.5, 41.5, 48, 65)],
    ]),
}

# Fronts taken in the sky's blue light: the colour that their paint has by day (red, green, blue).
WALLS = {"versal": (0.99, 0.98, 1.0)}
