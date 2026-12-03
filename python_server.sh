#!/bin/sh
# Serve the folder holding the VAL app folders (VAL_Data_Explorers, VAL_Species_Page, VAL_Web_Utilities),
# laid out like vtatlasoflife.org, so gbifDataConfig.js finds them the same way on every server.
# Open http://localhost:8019/VAL_Data_Explorers/_profile.html (or another page under VAL_Data_Explorers/).
cd "$(dirname "$0")/.." && python3 -m http.server 8019
