# USDA SR28 source files

`npm run foods` builds `public/foods.json` from the official USDA release
"National Nutrient Database for Standard Reference, Legacy Release 28" (public domain).

The raw files are not committed (40 MB). To rebuild the database:

1. Download `sr28asc.zip` from the USDA (ars.usda.gov, "SR28 Download Files", ASCII format).
2. Unzip `FOOD_DES.txt`, `NUT_DATA.txt`, `WEIGHT.txt` and `FD_GROUP.txt` into this folder.
3. Run `npm run foods`.

The file used for the committed `foods.json` had SHA-256
`8308fd1d224ef1e5331093748007180da01a7ac713cbac6a1f5bc2a03e1ee70a`.
