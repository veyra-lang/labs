# Country suggestions

[IP Geolocation by DB-IP](https://db-ip.com/). The January 2027
[IP to Country Lite](https://db-ip.com/db/download/ip-to-country-lite)
CSV is licensed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
The game converts address intervals into compact sorted boundaries, coalesces
adjacent areas and stores them compressed. The resolver ignores reserved ranges.
The data is approximate. It cannot establish residency, citizenship or identity.

Only the server process opens this table. It resolves an incoming connection
locally, without sending the player's IP to a database service. No lookup is
made on the frame or simulation path. Players can set or hide their flags.
An unavailable table leaves automatic selection empty.

To rebuild, download the monthly CSV archive from DB-IP and run
`python3 tools/rover-country-map.py dbip-country-lite-2027-01.csv.gz 42c8f11488eef072164a26e04e0054519b86e6c5`
from the repository root. Update the date, checksum of the uncompressed
CSV and the attribution when changing releases.
