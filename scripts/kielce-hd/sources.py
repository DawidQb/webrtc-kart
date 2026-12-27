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
    "bristol": _photo("b/b5/Kielce_Hotel_Bristol_02.jpg", 1920, "Kielce Hotel Bristol 02", *_ZALA),
}

# House fronts: the photograph, the front's corners in it (% from the top left, clockwise), and
# patches in the straightened picture: what to cover (left, top, right, bottom in %), where to copy
# it from (left, top), and whether mirrored.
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
}
