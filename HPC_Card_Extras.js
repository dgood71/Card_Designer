// Card extras for HPC_Blitz_Card_Maker.html - keep this file in the same folder as the page.
// Written by HPC Database Editor v1.9 on 2026-12-13. Safe to edit by hand; the page works without it.
// Each entry replaces the card data's own values when the card is loaded (anything left out keeps the data's value):
//   series:      [[series, key blank], ...]   the series list (column 1, column 2); [] = no series lines
//   title:       the card title printed in the top row
//   cat:         finder category: "lock", "auto", "moto", "marine" or "truck" (moves a card between Locks and Vehicles)
//   colA, colB:  the two column headings
//   note:        [line, ...]   the card notes printed above the depths arc (up to 3 lines); [] = no notes
//   spaceLabels, depthLabels: {"data label": "new label", ...}   cut numbers to rename
//   wide:        "0.085" = widen (wide-cut) lines on, side-line distance from centre in inches; false = off
// Keys: "id:34" = a card from Blitz_Card_Database.js (card #).
window.HPC_CARD_EXTRAS = {
  "id:1": {"series":[["D225-814","1970AM"],["E225-814","S1970AM"],["K1-1000","X150"],["L1-1000","1584"],["","RA4,RA3"],["","RN27,RB2"],["","RB3"]]},
  "id:32": {"series":[["AD, BH, D, DA, F","22B"],["FC, FH, H, HL, HU","R22B"],["JB, L, MH, P, PC","R1003M"],["PM, XA","1003M"],["","C0106"]]},
  "id:38": {"series":[["Junkunc/American","PTKB-1"],["4 digit: restricted","PTKB-2"],["5 & 6 digit: direct","PT747-1"],["","1045"],["","A1045"],["","A1041U"]]},
  "id:42": {"series":[["AC, L, N, P","7K"],["S, T, X","1525"],["","1092B"],["","1092VA"],["","1092VR"],["","M2"]]},
  "id:43": {"series":[["1-10000","1K"],["10/11/13/20/23","15K"],["26/34/35H","17K"],["10L/N/R/T","1092"],["19N, 21T","1092N"],["A, E, J, J3U, O","1092H"],["U, USN, W, X","M1"],["","M10"],["","M11"]]},
  "id:44": {"series":[["Various National","D8785"],["cabinet disc lock","D8789"],["Factory codes","1069N"],["0=1 2=2 4=3 6=4","1069/E"],["","R03"],["","R01"],["C346A=31121"],["C390A=31211"],["C413A=13324"],["C415A=12343"],["C420A=13434"],["C642A=21222"]]},
  "id:60": {"series":[["MODELS 1,2,3,4,5,","M1,1092"],["6,11,33,34,35,36,","1092R,1K,2K"],["37,39,77,425,475","15K,17K"]]},
  "id:67": {"series":[["K & N series"],["Direct digit codes"],["Read bow to tip"],["5½ = constr. MK"]]},
  "id:83": {"series":[["Direct digit codes","KW9"],["Read bow to tip","KW10"],["CW-1011 in 1st pos.","01-07743"],["CW-1014 in 2-6","01-07615"],["R = rekeying notch"],["MACS=4"]]}
};
