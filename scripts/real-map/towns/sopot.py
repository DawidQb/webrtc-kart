"""Sopot: where it is and which part of its map the Baltic track shows (see ../baltic.py)."""

ORIGIN = 54.4462, 18.5690  # the west end of Skwer Kuracyjny, the square before the pier
BASE = 0.0  # y = 0 is the mean sea level

# west, south, east, north
MAP_BOX = 18.500, 54.400, 18.640, 54.490

# What the game shows (metres east, metres south of the origin): west, north, east, south.
SHOWN = -330, -640, 460, 640
# How far the coastline runs, north and south.
COAST = -3200, 3600
# Modelled by hand, or standing where the race passes (kiosks, a covered walk): left out.
LANDMARKS = {"Sofitel Grand Sopot", "Sheraton Sopot", "Dom Zdrojowy", "Meridian"}
