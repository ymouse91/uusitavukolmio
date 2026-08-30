# Uusi Tavukolmio

Staattinen HTML/JS/CSS PWA-versio iPadin vaakanaytolle.

## Kaynnistys paikallisesti

Selain ei yleensa anna `fetch`-pyyntojen lukea paikallisia `data/*.txt`-tiedostoja suoraan `file://`-osoitteesta, joten kaynnista kansiossa kevyt palvelin:

```powershell
cd C:\Users\jouko\Documents\uusitavukolmio
python -m http.server 8877
```

Avaa sen jalkeen:

```text
http://localhost:8877
```

## Data

- `data/tavukolmiot.txt` on kopio pipeline-kansion tiedostosta `tavukolmiot.txt`.
- `data/sallitut_sanat.txt` on kopio pipeline-kansion tiedostosta `kaksitavuiset_sanat_kotus_puhdistettu.txt`.

Kolmiot ovat riveina muodossa:

```text
tavu,tavu,tavu,pisteet
```

Sanalista voi sisaltaa tavutettuja sanoja muodossa `ta-vu`; peli normalisoi yhdysmerkit pois ennen tarkistusta.
