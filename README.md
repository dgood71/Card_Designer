# HPC Blitz Card Creator

Offline web pages for making, checking and printing depth & space code cards for the **HPC Blitz 1200** key machine.

**Open the site:** start at `index.html` (it opens `HPC_Blitz_Launcher.html`). The pages also work straight from a folder on your computer - no install, no internet connection needed.

## The pages

| Page | What it does |
|---|---|
| `HPC_Blitz_Launcher.html` | Home page: links to every tool and shows what's in the folder |
| `HPC_Blitz_Card_Maker.html` | Find a card in the database and make, adjust, print or save it as PDF / SVG |
| `HPC_Blitz_Card_Print.html` | Print any number of cards, two to a landscape sheet |
| `HPC_Blitz_Card_Editor.html` | Database Editor: edit every field of every card, with a live card preview |
| `HPC_Blitz_Card_Submit.html` | Submit a new card or a correction (opens a GitHub issue); maintainers review submissions here |
| `HPC_Blitz_Micrometer_Card.html` | Micrometer cards for checking and setting up the machine |
| `HPC_Blitz_Blank_Card.html` | A blank card for marking an unknown key by hand |
| `HPC_Blitz_Help.html` | The user guide |

## The data

* `Blitz_Card_Database.json` - the card database (the master copy): one record per card, each with a permanent card number.
* `Blitz_Card_Database.js` - the same data in the form the pages load. The Database Editor writes both files together.
* `HPC_Card_Extras.js` - per-card extras (series lists, notes, labels, titles) that replace the database's values.
* `Blitz_Card_KeyMap.js` - translates card keys saved before the database existed.
* `HPC_Card_Render.js` - the card drawing shared by all the card pages.

## Printing

Print at **100% / actual size**. Each card can carry scale-check rulers; if they don't measure exactly, enter the measured sizes under *Printer scale correction* in the Card Maker.

## Saving changes

The Database Editor and the Card Maker's *Save to extras* write files on your own computer (Chrome or Edge save straight into a folder you pick; other browsers download the files). Changes to the published site are made by committing the updated files to this repository.

## Contributing cards

Missing a card, or found a mistake? Open **Submit a card or correction** from the launcher (or `HPC_Blitz_Card_Submit.html`). It builds a GitHub issue with the card filled in; the maintainer checks it and adds it to the database.
