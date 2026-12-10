/* Dane bossów, pozycji i punktów startowych.
   Pozycje: dane społeczności tibiamaps (tibia-map-data). [x, y, piętro, typ]; typ 0 = spawn, 1 = przybliżone, 2 = wejście / wskazówka. */
'use strict';

const DATA = {
 "Wszędzie":["World Devourer","Dreamcourt nemesis bosses","Furyosa"],
 "Thais":["Frog Prince","Grorlam","Jessie The Wicked","General Murius","Yakhal","Rukor Zad","(Ghazbaran)","(Final Thais)"],
 "Carlin":["Robby The Reckless","Zarabustor"],
 "Venore":["Xenia","Yaga The Crown","Bane Lord","Dharlion","Mornenion"],
 "POI":["Mr. Punish","Massacre","The Imperor","The Handmaiden","The Plasmother","Countless Sorrow","Dracola"],
 "Ab'Dendriel":["Warlord Ruzard","Rotworm Queen","Evil Eye","Zevelon Duskbringer"],
 "Darashia":["White Pale","Gravelord Oshuran","Arachir the Ancient One","Captain Jones","(Zomba)","(Pale Count)","(Final Feru)"],
 "Zao":["Battlemaster Zunzu","Dreadmaw","Flamecaller Zazrak","The Voice of Ruin","Fleabringer","Grand Mother Foulscale","Hatebreeder","Cublarc the Plunderer","(The Blightfather)","(Chizzoron the Distorter)","(Zulazza the Corruptor)"],
 "Ankrahmun":["Tzumrah the Dazzler"],
 "Edron":["The Big Bad One","Shlorg","Sir Valorcrest","The Old Whopper","Mathatheb","Big Boss Trolliver","Dreadful Disruptor","(Orshaabal)","(Feroxa)"],
 "Liberty Bay":["Tyrn","The Hungerer","The Mean Musher","The Manhunter","Grandfather Tridian"],
 "Nargor":["Diblis the Fair"],
 "Goroma":["(Mokebe)","(Morgaroth)","(Ferumbras)"],
 "Port Hope":["Smuggler Baron Silvertoe","Oodok Witchmaster","Arthom the Hunter","The Welter","High Templar Cobrass","Hairman the Huge","Raxxias"],
 "Svargrond":["Ocyakao","Zushuka","Barbaria","Man in the cave","Hirintror","Percht Queen"],
 "Kazordoon":["Burster","Foreman Kneebiter","Elvira","Groam"],
 "Roshamuul":["(Omrafir)","(Gaz'haragoth)"],
 "Vengoth":["Anmothra","Irashae","Chikhaton","Phrodomo","Tenesphar"]
};

const POS = {"Frog Prince":[[32382,32129,7,1]],"Jessie The Wicked":[[32372,32220,11,0]],"Warlord Ruzard":[[32969,31725,5,0]],"Grorlam":[[32381,32063,12,0],[32423,32000,15,0],[32392,32029,11,1],[32374,32005,12,1],[32394,32019,12,1],[32412,32007,12,1],[32421,32041,12,1],[32372,32010,13,1],[32398,32015,13,1],[32414,31994,13,1],[32391,32015,14,1],[32410,32005,14,1],[32433,31995,14,1]],"General Murius":[[32418,32121,15,0]],"Rukor Zad":[[32603,32386,10,0]],"Ghazbaran":[[32227,31156,15,0],[32228,31188,12,2]],"Robby The Reckless":[[32197,31808,9,0]],"Zarabustor":[[32509,31595,14,0]],"Xenia":[[32891,31888,8,0]],"Yaga The Crown":[[32712,32011,11,0],[32710,32007,9,2]],"Mornenion":[[33087,32157,7,0]],"Mr. Punish":[[32762,32242,15,1]],"Massacre":[[32875,32266,15,1]],"The Imperor":[[32906,32217,15,1]],"The Handmaiden":[[32785,32283,15,1]],"The Plasmother":[[32836,32332,15,1]],"Countless Sorrow":[[32794,32364,15,0]],"Dracola":[[32835,32309,15,1]],"Rotworm Queen":[[33061,32370,9,0],[33238,31841,9,0],[32774,31601,12,0],[32263,32689,10,1]],"Evil Eye":[[32809,31611,14,0]],"Zevelon Duskbringer":[[32766,31578,11,0]],"White Pale":[[33130,32431,9,0],[32226,32760,10,0],[33268,31870,11,0]],"Gravelord Oshuran":[[32974,32396,12,0]],"Arachir the Ancient One":[[32965,32404,12,0]],"Captain Jones":[[33322,32183,7,0]],"Zomba":[[33135,32441,7,1]],"Pale Count":[[33001,32432,12,2],[32964,32421,14,2]],"Battlemaster Zunzu":[[33233,31239,7,0],[33205,31239,7,1],[33271,31237,7,1]],"Dreadmaw":[[33272,31165,5,1],[33286,31159,7,1],[33296,31139,7,1]],"Flamecaller Zazrak":[[33251,31152,6,0],[33177,31217,7,0]],"The Voice of Ruin":[[33284,31085,9,0],[33312,31130,9,0]],"Fleabringer":[[33248,31418,7,1],[33095,31378,8,1],[33111,31459,8,1]],"Grand Mother Foulscale":[[33311,31178,7,0]],"Cublarc the Plunderer":[[33089,31371,7,1],[33236,31420,7,1],[33325,31449,7,1]],"The Blightfather":[[33301,31153,7,0]],"Chizzoron the Distorter":[[33347,31609,4,0]],"Tzumrah the Dazzler":[[33326,32650,11,0]],"The Big Bad One":[[33171,31681,7,1]],"Shlorg":[[33169,31729,9,1]],"Sir Valorcrest":[[33263,31768,10,0]],"The Old Whopper":[[33314,31666,11,0]],"Big Boss Trolliver":[[33134,31723,10,0]],"Dreadful Disruptor":[[32035,31372,11,0]],"Tyrn":[[32439,32838,9,1],[33056,32393,14,1]],"The Hungerer":[[32163,32865,9,0]],"The Mean Musher":[[32163,32865,9,0]],"The Manhunter":[[32163,32865,9,0]],"Grandfather Tridian":[[32412,32778,11,1]],"Diblis the Fair":[[32003,32792,9,0],[32010,32798,10,0]],"Smuggler Baron Silvertoe":[[32541,32649,10,1]],"Oodok Witchmaster":[[32888,32788,7,1]],"Arthom the Hunter":[[32888,32788,7,1]],"The Welter":[[33021,32662,5,0]],"High Templar Cobrass":[[32957,32841,8,1]],"Hairman the Huge":[[32846,32509,8,0]],"Ocyakao":[[32352,31050,7,1]],"Zushuka":[[31943,31386,9,0]],"Barbaria":[[32006,31417,7,1]],"Man in the cave":[[32131,31147,3,1]],"Hirintror":[[32366,31052,8,0],[32145,31215,10,1],[32211,31276,10,1]],"Burster":[[32449,32417,10,0]],"Foreman Kneebiter":[[32550,31876,15,0]],"Elvira":[[32511,31909,11,0]],"Groam":[[32625,32026,10,1]],"Anmothra":[[32637,32311,8,0]],"Chikhaton":[[33320,31741,8,0]],"Phrodomo":[[32150,31822,8,0]]};

const TYPE = ["miejsce spawnu", "przybliżone miejsce", "wejście / wskazówka"];

/* [nazwa, x, y, piętro] */
const STARTS = [["Thais",32369,32241,7],["Carlin",32360,31782,7],["Ab'Dendriel",32732,31634,7],["Venore",32957,32076,7],["Port Hope",32595,32746,7],["Liberty Bay",32317,32826,7],["Ankrahmun",33194,32853,7],["Darashia",33213,32454,7],["Edron",33191,31818,7],["Svargrond",32213,31133,7],["Kazordoon",32649,31925,11],
 /* depo / świątynie ze znaczników tibia-map-data */
 ["Farmine",33019,31458,10],["Yalahar",32793,31248,7],["Rathleton",33594,31899,6],["Gray Beach",33447,31316,8],["Krailos",33657,31657,7],["Issavi",33920,31480,7],["Roshamuul",33553,32389,7]];
