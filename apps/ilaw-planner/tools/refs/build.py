import json,re,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from extract import sec
HERE=os.path.dirname(os.path.abspath(__file__)); WEB=HERE+'/../../web/src/data/'
OS='https://openstax.org/details/books/'
SRC={
 'bio':dict(title='Concepts of Biology (OpenStax)',cite='Fowler, S., Roush, R., & Wise, J. (2013). Concepts of Biology',by='OpenStax, Rice University. CC BY 4.0, adapted.',url=OS+'concepts-biology'),
 'bio2':dict(title='Biology 2e (OpenStax)',cite='Clark, M. A., Douglas, M., & Choi, J. (2018). Biology 2e',by='OpenStax, Rice University. CC BY 4.0, adapted.',url=OS+'biology-2e'),
 'chem':dict(title='Chemistry 2e (OpenStax)',cite='Flowers, P., Theopold, K., Langley, R., & Robinson, W. R. (2019). Chemistry 2e',by='OpenStax, Rice University. CC BY 4.0, adapted.',url=OS+'chemistry-2e'),
 'astro':dict(title='Astronomy 2e (OpenStax)',cite='Fraknoi, A., Morrison, D., & Wolff, S. C. (2022). Astronomy 2e',by='OpenStax, Rice University. CC BY 4.0, adapted.',url=OS+'astronomy-2e'),
 'phys':dict(title='Physics (OpenStax)',cite='Urone, P. P., & Hinrichs, R. (2020). Physics',by='OpenStax, Rice University. CC BY 4.0, adapted.',url=OS+'physics'),
 'pagasa':dict(title='DOST-PAGASA',cite='DOST-PAGASA',by='',url='https://www.pagasa.dost.gov.ph'),
 'phivolcs':dict(title='DOST-PHIVOLCS',cite='DOST-PHIVOLCS',by='',url='https://www.phivolcs.dost.gov.ph/volcanoes-of-the-philippines/'),
 'usgs':dict(title='U.S. Geological Survey (USGS)',cite='U.S. Geological Survey',by='',url='https://www.usgs.gov'),
 'eia':dict(title='U.S. Energy Information Administration (EIA)',cite='U.S. Energy Information Administration',by='',url='https://www.eia.gov/energyexplained/hydropower/tidal-power.php'),
 'doe':dict(title='Department of Energy, Philippines',cite='Department of Energy, Philippines',by='',url='https://doe.gov.ph'),
 'ndrrmc':dict(title='NDRRMC, Philippines',cite='NDRRMC, Philippines',by='',url='https://www.ocd.gov.ph'),
}
# book, module, label, competencies (number in the BoW file), headings to take ('' = the text before the first heading); None = all
B=[
 ('bio','m45535','Section 16.2, Digestive System',[1,2],['','The Human Digestive System','Oral Cavity','Esophagus','Stomach','Small Intestine','Large Intestine','Accessory Organs']),
 ('bio','m45534','Section 16.1, Homeostasis and Osmoregulation',[2],['Homeostasis','Osmoregulation','Excretory System']),
 ('bio','m45536','Section 16.3, Circulatory and Respiratory Systems',[2],None),
 ('bio2','m66596','Section 30.1, The Plant Body',[3],None),
 ('bio2','m66597','Section 30.2, Stems',[3],['','Stem Anatomy']),
 ('bio2','m66598','Section 30.3, Roots',[3],['','Types of Root Systems','Root Growth and Anatomy']),
 ('bio2','m66599','Section 30.4, Leaves',[3],['','Structure of a Typical Leaf','Leaf Structure and Function']),
 ('bio2','m66600','Section 30.5, Transport of Water and Solutes in Plants',[3],['','Movement of Water and Minerals in the Xylem','Control of Transpiration','Transportation of Photosynthates in the Phloem']),
 ('bio','m45469','Section 8.1, Mendel’s Experiments',[4,5],None),
 ('bio','m45470','Section 8.2, Laws of Inheritance',[4,5],['','Phenotypes and Genotypes','Law of Dominance','Monohybrid Cross and the Punnett Square','Law of Segregation','Test Cross']),
 ('bio2','@22.0','Chapter 22, Introduction (six kingdoms and three domains)',[6],None),
 ('bio','m45507','Section 12.1, Organizing Life on Earth',[6,7],['','The Levels of Classification','Classification and Phylogeny']),
 ('bio','m45532','Section 15.6, Vertebrates',[7],['Mammals','Primates']),
 ('bio2','m66594','Section 29.7, The Evolution of Primates',[7],['','Characteristics of Primates']),
 ('bio','m45559','Section 20.2, Biogeochemical Cycles',[8],['','The Water Cycle','The Carbon Cycle','The Biological Carbon Cycle','The Biogeochemical Carbon Cycle']),
 ('bio','m45448','Section 5.1, Overview of Photosynthesis',[8,9,10,11],None),
 ('bio','m45453','Section 5.3, The Calvin Cycle',[9],['']),
 ('bio','m45438','Section 4.2, Glycolysis',[9,10],['','Glycolysis']),
 ('bio','m45439','Section 4.3, Citric Acid Cycle and Oxidative Phosphorylation',[9,10],None),
 ('bio','m45432','Section 3.3, Eukaryotic Cells',[10],['Mitochondria','Animal Cells versus Plant Cells','Chloroplasts']),
 ('chem','m68685','Section 2.1, Early Ideas in Atomic Theory',[12],None),
 ('chem','m68687','Section 2.2, Evolution of Atomic Theory',[12,14],None),
 ('phys','m54582','Section 22.1, The Structure of the Atom',[12,13],['','Rutherford’s Experiment','Bohr’s Explanation of the Hydrogen Spectrum']),
 ('chem','m68732','Section 6.2, The Bohr Model',[12],None),
 ('chem','m68692','Section 2.3, Atomic Structure and Symbolism',[13,14,15,17,20],['','Chemical Symbols','Isotopes']),
 ('chem','m68667','Section 1.2, Phases and Classification of Matter',[15],['Classifying Matter','Atoms and Molecules']),
 ('chem','m68695','Section 2.5, The Periodic Table',[16,17,18,19,21],None),
 ('chem','m68734','Section 6.4, Electronic Structure of Atoms',[19,21],['Electron Configurations and the Periodic Table']),
 ('astro','m59825','Section 8.1, The Global Perspective',[22,23,26,27],['','Earth’s Interior']),
 ('astro','m59826','Section 8.2, Earth’s Crust',[23,24,25,26,27],['','Composition of the Crust','Plate Tectonics','Rift and Subduction Zones','Fault Zones and Mountain Building','Volcanoes']),
 ('astro','m59789','Section 4.6, Ocean Tides and the Moon',[32],None),
 ('phys','m54123','Section 3.1, Acceleration',[34,35],None),
 ('phys','m54142','Section 4.3, Newton’s Second Law of Motion',[34],None),
 ('phys','m54181','Section 6.2, Uniform Circular Motion',[35],['','Centripetal Acceleration','Centripetal Force']),
 ('phys','m54110','Section 2.3, Position vs. Time Graphs',[36],None),
 ('phys','m54094','Section 2.4, Velocity vs. Time Graphs',[36],None),
 ('phys','m54116','Section 3.2, Representing Acceleration with Equations and Graphs',[36],None),
 ('phys','m54271','Section 9.1, Work, Power, and the Work–Energy Theorem',[37,39,40,41],None),
 ('phys','m54273','Section 9.2, Mechanical Energy and Conservation of Energy',[37,38,41,42],None),
 ('phys','m54357','Section 16.1, Reflection',[44],None),
 ('phys','m54365','Section 16.2, Refraction',[44],None),
 ('phys','m54361','Section 16.3, Lenses',[44],['','Characteristics of Lenses','Physics of the Eye']),
]
# Facts from government pages, in ILAW's own words (read January 2, 2027).
N=[
 ('usgs','How Much Water Is There on Earth?',[22],'https://www.usgs.gov/water-science-school/science/how-much-water-there-earth',
  'Water covers about 71 percent of Earth’s surface. Land makes up the remaining 29 percent, roughly.\nAbout 96.5 percent of all the water on Earth is in the oceans, and it is salt water. Only a small part is fresh water, and much of that is ice or groundwater.'),
 ('usgs','Principal Types of Volcanoes',[24,25],'https://pubs.usgs.gov/gip/volc/types.html',
  'Geologists group volcanoes into four main kinds: cinder cones, composite volcanoes (stratovolcanoes), shield volcanoes, and lava domes. The shape of a volcano depends on what it erupts: runny lava spreads far and builds gentle slopes, while thick (viscous) lava and broken fragments pile up near the vent and build steep slopes.\n\nCinder cone: the simplest kind. Gas-charged lava is blown into the air, breaks into small fragments, and falls as cinders around a single vent. It forms a circular or oval cone with a bowl-shaped crater at the top. Most are small: they rarely rise more than about 300 meters (1,000 feet) above their surroundings. Example: Parícutin, Mexico, which began in a farm field in 1943.\n\nComposite volcano or stratovolcano: a large, steep-sided, symmetrical cone built of alternating layers of lava flows, volcanic ash, cinders, blocks, and bombs. It may rise as much as about 2,400 meters (8,000 feet) above its base. Examples: Mount Fuji in Japan and Mount St. Helens in the United States.\n\nShield volcano: built almost entirely of very fluid basalt lava flows that spread over great distances in thin sheets. It is broad with gentle slopes, like a warrior’s shield lying on the ground. Eruptions are mostly quiet outflows of lava. Example: Mauna Loa, Hawaii, the largest shield volcano.\n\nLava dome: a small, steep-sided, bulbous mass formed by lava that is too viscous to flow far, so it piles up over and around the vent. It grows mostly by expansion from within. Examples: Novarupta in Alaska and Mont Pelée in Martinique.'),
 ('usgs','Volcano Glossary (silica and viscosity of lava)',[24,25],'https://pubs.usgs.gov/gip/volcus/page42.html',
  'The composition of magma, above all its silica content, controls how easily lava flows, and so the shape of the cone.\nBasalt: less than 53 percent silica; low viscosity (flows easily). It builds shield volcanoes.\nAndesite: 53 to 63 percent silica; moderate viscosity. Dacite: 63 to 68 percent silica; high viscosity. Rhyolite: more than 68 percent silica; very high viscosity. These lavas build steep slopes and lava domes.\nMore silica means more viscous lava and a steeper cone. Viscous magma also traps gas, which can make eruptions explosive.'),
 ('phivolcs','Classification of Philippine Volcanoes',[24],'https://www.phivolcs.dost.gov.ph/volcanoes-of-the-philippines/',
  'PHIVOLCS classifies volcanoes by their eruptive history.\nActive: erupted within historical times (the last 600 years, with accounts documented by people), or within the last 10,000 years based on the analysis of young volcanic deposits. PHIVOLCS lists 24 active volcanoes in the Philippines.\nPotentially active: looks young in its form but has no historical or analytical record of eruption.\nInactive: no recorded eruption, and its form has been deeply weathered and eroded, with deep and long gullies.\nMany older books use the words active, dormant, and extinct. In the Philippines, use the official PHIVOLCS terms.'),
 ('pagasa','About Tropical Cyclones',[28,30],'https://www.pagasa.dost.gov.ph/information/about-tropical-cyclone',
  'A tropical cyclone is a low-pressure system with a warm core that forms over warm tropical or subtropical waters and has an organized circulation. Typhoon, hurricane, and cyclone are regional names for the same kind of storm. Its energy is the latent heat released when water vapor from the ocean condenses into clouds.\n\nHow a typhoon develops. Conditions needed: (1) warm ocean water, above about 26 to 27 degrees Celsius; (2) plenty of warm, moist air that can rise high into the atmosphere; (3) a location more than about 5 degrees of latitude from the equator, where the Coriolis effect is strong enough to make the storm rotate; (4) weak vertical wind shear (winds that do not change much with height); (5) an existing low-level disturbance, with air spreading out (diverging) at high levels.\nSequence: warm seawater evaporates; the warm, moist air rises and leaves low pressure at the surface; more air flows in and, because of Earth’s rotation, spirals around the center; the vapor condenses and releases heat, which makes air rise faster and the pressure fall further.\n\nParts: pressure is lowest at the center or eye. The strongest winds are just outside the eye.\n\nStages: formative, immature (deepening), mature, and decaying. The average life of a tropical cyclone is about six days.\n\nMovement: cyclones that form in the Pacific generally move west or west-northwest toward the Philippines at an average of about 19 kilometers per hour, guided by the large air currents above them. Those that form in the West Philippine Sea or South China Sea generally move north or northeast.\n\nHow bodies of water and landforms affect typhoons: warm ocean water supplies the moisture and heat that keep a typhoon strong. Over land the supply of moisture is cut off, and friction and mountains slow and break the circulation, so the typhoon weakens. It also weakens over colder water or in cold, dry air. A typhoon can strengthen again if it returns to warm sea.'),
 ('pagasa','Classification of Tropical Cyclones',[28,29],'https://www.pagasa.dost.gov.ph/information/about-tropical-cyclone',
  'PAGASA classification of tropical cyclones by maximum sustained winds (in use since March 23, 2022):\nTropical Depression (TD): below 62 km/h.\nTropical Storm (TS): 62 to 88 km/h.\nSevere Tropical Storm (STS): 89 to 117 km/h.\nTyphoon (TY): 118 to 184 km/h.\nSuper Typhoon (STY): 185 km/h or higher.'),
 ('pagasa','Tropical Cyclones in the Philippines',[28],'https://www.pagasa.dost.gov.ph/climate/tropical-cyclone-information',
  'More tropical cyclones enter the Philippine Area of Responsibility (PAR) than anywhere else in the world: about 20 each year on average. About 8 or 9 of them cross the Philippines. The peak of the typhoon season is July through October, when nearly 70 percent of typhoons develop.\nWhy the Philippines is prone to typhoons: it lies in the western part of the North Pacific Ocean, where the sea is warm and typhoons often form, and typhoons that form east of the country usually move west or west-northwest toward it.'),
 ('pagasa','Philippine Area of Responsibility',[29],'https://www.pagasa.dost.gov.ph/learning-tools/philippine-area-of-responsibility',
  'The Philippine Area of Responsibility (PAR) is the area that PAGASA monitors most closely. It is enclosed by lines that connect these points: 5°N 115°E, 15°N 115°E, 21°N 120°E, 25°N 120°E, 25°N 135°E, and 5°N 135°E, and back to the first point. When a tropical cyclone is inside the PAR, PAGASA issues tropical cyclone bulletins and gives the storm a local name.\nThe PAR is bigger than the Philippines itself: a storm can be inside the PAR without hitting land.\nTo trace a track: read the latitude (°N) and longitude (°E) of the storm’s center at each time, plot each point on the map, and connect the points in order. Any practice coordinates that are not real records must be labeled “sample data”.\nThe PAR is not a rectangle and not Philippine territory: its western side is slanted from 15°N 115°E to 21°N 120°E, and it also covers other places. Its eastern side (135°E) is far out at sea, about 900 km from the nearest Philippine land: no province is near it. So 18°N 116°E is outside the PAR although it is between 115°E and 135°E.\nHow fast a tropical cyclone moves: PAGASA bulletins often show 10 to 25 km/h. In 12 hours that is only about 1 to 3 degrees on the map, so sample positions 12 hours apart must be about 2 degrees apart, and positions 24 hours apart about 4 degrees apart.'),
 ('pagasa','Tropical Cyclone Wind Signals',[31],'https://www.pagasa.dost.gov.ph/learning-tools/tropical-cyclone-wind-signal',
  'PAGASA, under the Department of Science and Technology (DOST), warns places that may have strong winds through the Tropical Cyclone Wind Signals (TCWS). The five levels, with the expected wind and the warning lead time:\nSignal No. 1: 39 to 61 km/h, 36 hours.\nSignal No. 2: 62 to 88 km/h, 24 hours.\nSignal No. 3: 89 to 117 km/h, 18 hours.\nSignal No. 4: 118 to 184 km/h, 12 hours.\nSignal No. 5: 185 km/h or higher, 12 hours.\nA higher number means stronger winds and less time to prepare. Wind signals warn about wind only; heavy rain, flood, landslide, and storm surge have their own warnings.'),
 ('ndrrmc','National Disaster Risk Reduction and Management Plan 2020-2030',[31],'https://wrd.unwomen.org/sites/default/files/2023-02/PHILIPPINES_NDRRMP_2020-2030.pdf',
  'Republic Act No. 10121 (Philippine Disaster Risk Reduction and Management Act of 2010) created the system that supports communities before, during, and after disasters such as typhoons. The four parts of this work and the national agencies that lead them:\nPrevention and mitigation: Department of Science and Technology (DOST), which includes PAGASA.\nPreparedness: Department of the Interior and Local Government (DILG).\nResponse and early recovery: Department of Social Welfare and Development (DSWD).\nRehabilitation and recovery: National Economic and Development Authority (NEDA), which became the Department of Economy, Planning, and Development (DEPDev) in 2025.\nThe Office of Civil Defense (OCD) coordinates the work. Response includes evacuation, search and rescue, damage assessment, management of evacuation centers, and giving relief. Local government units lead the action in their own communities.'),
 ('eia','Tidal Power Explained',[33],'https://www.eia.gov/energyexplained/hydropower/tidal-power.php',
  'Tides can be used to produce electricity, a renewable source of energy, where the difference between high tide and low tide (the tidal range) is big. To be economical, a tidal plant needs a tidal range of at least about 3 meters (10 feet).\nTidal barrage: a structure like a dam across an inlet or bay. Gates let the basin fill at high tide; at low tide the water flows out through turbines that turn generators. Some barrages make electricity in both directions.\nTidal turbines: look and work like wind turbines but stand on the sea floor where tidal currents are strong. Water is about 800 times denser than air, so the turbines must be sturdier.\nTidal plants in the world: Sihwa Lake, South Korea (254 megawatts, the largest) and La Rance, France (240 megawatts, the oldest and second largest).\nPossible problems: barrages can change water levels in the basin, make the water cloudy, and harm plants and animals in the estuary.'),
 ('usgs','Hydroelectric Power: How It Works',[43],'https://www.usgs.gov/water-science-school/science/hydroelectric-power-how-it-works',
  'In a hydroelectric plant, a dam stores water high up in a reservoir or lake. The stored water has gravitational potential energy because of its height. When the gates open, gravity pulls the water down through a large pipe called the penstock, and its potential energy becomes kinetic energy. The moving water turns a turbine (mechanical energy). The turbine turns a generator, which changes the mechanical energy into electrical energy. Power lines carry the electricity to homes, communities, and industry.\nEnergy chain: gravitational potential energy, then kinetic energy, then mechanical energy, then electrical energy. The reservoir works much like a battery: it stores energy in the form of water. No fuel is burned, but a dam costs much to build and can affect fish, river flow, and communities.'),
 ('doe','List of Existing Power Plants',[43],'https://doe.gov.ph',
  'Examples of dam-type hydroelectric plants in the Philippines, from the lists of the Department of Energy (installed capacity in megawatts, MW):\nSan Roque, San Manuel, Pangasinan: 435 MW (December 2018 list).\nCaliraya, Lumban, Laguna: 39.1 MW (December 2018 list).\nAgus 1, Marawi City, Lanao del Sur: 80 MW; Agus 2, Saguiaran, Lanao del Sur: 180 MW; Agus 4, Baloi, Lanao del Norte: 158.1 MW (December 2021 list). The Agus plants stand along the Agus River, which flows from Lake Lanao.'),
]
# DepEd's own lesson exemplars (its copies on Google Drive), linked only, never copied: their notice forbids it. Matched to the
# competencies by nash.com.ph/curriculum/grade-8/science/lesson-exemplars (read January 2, 2027).
G='https://drive.google.com/file/d/%s/view'
LE=[
 ('Quarter 1, Week 1','1gjRv3Zd-NOHN4GEpzWBav_xoEV7RRZRR',[1,2]),('Quarter 1, Week 3','1eiMCW7MO7cdzB9CaD1gOnENW938DvpVH',[4]),('Quarter 1, Week 4','1ugppss_DYwRX-DOqkENVis1AjORvEc-u',[4]),
 ('Quarter 1, Weeks 5-6','1cIK4rPtZW5g8cUsN5-Yl4Um8Axexp_13',[6]),('Quarter 1, Week 7','1Q-V-E3Fm1r00ShPIRF5fv-vXPl5qaWLg',[8,9,10,11]),('Quarter 1, Week 8','1ZFMTpQxDH1ZkzkesoDgK1aKgkoyoAp51',[8,9,10,11]),
 ('Quarter 2, Week 1','1K0kS1z_vehanWSPVzyqqI3UuA0zHltch',[12,14]),('Quarter 2, Week 2','17fr2D0tN9u7b6KGQC5L9DspnQX2BTcYc',[13,14]),('Quarter 2, Week 3','1EgPy2fr1W7j24FPSKdKGuTwR-XyeNLSg',[13,14]),
 ('Quarter 2, Week 4','1AGNrTgslTbnQUmgxR3m12g5rJPifkQXZ',[15]),('Quarter 2, Week 5','1RWtnv9K2EnO4MvYXW92mzk_HUAbzcULq',[16,17,18,19,20,21]),('Quarter 2, Week 6','1Y35yeLxEG3UAqP5x61AtM3Qa-VSypI64',[16,17,18,19,20,21]),('Quarter 2, Weeks 7-8','17_hVJb_wn_P3oHiYQGAlLNGgqxdprrmL',[16,17,18,19,20,21]),
 ('Quarter 3, Week 1','1nsgmGdwzSKMUypv2LwAHZjtQolUy4hKt',[22,23]),('Quarter 3, Week 2','16-T4yrT5ot0nN1w_dBqPGNWB0L1UcK34',[24]),('Quarter 3, Week 3','1b-cf_Zv5wsA7jBNE8QNPbAks_4lUfw2b',[24,25]),
 ('Quarter 3, Week 4','1WuQiUxT78jhz1qbWbM-BDcx0aXGSxwtv',[28]),('Quarter 3, Weeks 7-8','1Dr1NBfka5JxrlT0jXAfO8LS8ruOqvKfr',[32]),
 ('Quarter 4, Week 1','1S-Px4_irVqRBnQqhMaRS0d43yTDv-oYr',[34,35]),('Quarter 4, Week 2','1Wt6IpA45M-LTCwTOufEfghA2PfuqjcFE',[36]),('Quarter 4, Weeks 3-4','1veRLS1LAoeymKO01pvFqC9XpmbGBCAnn',[34,35]),
 ('Quarter 4, Week 5','1R5hX_mIzEqe120rDz8I-G1cObt-Z0WKn',[41]),('Quarter 4, Week 6','1xAfQm1Z8btlspjilguvQXjlInoFeM4mr',[42,43]),('Quarter 4, Weeks 7-8','1RMAqCOWsPlk6pVLLc4croPt4zsAx8yd6',[44]),
]
STOP={'Art Connections','Multiple Choice','Review Questions','Visual Connection Questions','Chemistry End of Chapter Exercises','Concept Items','Problems','Performance Task','Critical Thinking Questions'}
SKIPH={'Section Key Terms','Learning Objectives','Key Equations','Problem-Solving Steps','Summary of Problem Solving','Constant Acceleration','Nutrition'}
def take(lines,only):
  out=[];h='';seen=set();keep=only is None or '' in only
  for l in lines:
    if l.startswith('## '):
      h=l[3:].strip(); seen.add(h)
      if h in STOP or h.startswith('Test Prep'): break
      keep=(only is None or h in only) and h not in SKIPH
      if keep: out.append('\n'+h)
      continue
    if keep and not l.startswith('By the end of this section'): out.append(l)
  miss=[x for x in (only or []) if x and x not in seen]
  return '\n\n'.join(out),miss
def fix(t):
  t=t.replace('atomic number(Z)=number of protonsmass number(A)=number of protons+number of neutronsA−Z=number of neutrons','atomic number (Z) = number of protons; mass number (A) = number of protons + number of neutrons; A − Z = number of neutrons').replace('F_net=maorΣF=ma','F_net = ma or ΣF = ma').replace('PE_e=mgd','PE=mgd').replace(', PEe.',', PE.').replace('Earth^’s','Earth’s').replace('(1)/(2)','1/2').replace('^th century',' th century').replace('19 th','19th').replace('20 th','20th')
  t=re.sub(r'\b(ml) =',r'm\1',t) if False else t
  t=re.sub(r'([a-zA-Z]{3,}[.;])([A-Z][a-z])',r'\1 \2',t); t=re.sub(r' +([,.;)])',r'\1',t)
  t=re.sub(r'\[Figure: ([^\]]{20,400})[^\]]*\]',r'[Figure: \1]',t)
  return re.sub(r'\n{3,}','\n\n',re.sub(r'[ \t]+',' ',t)).strip()
from toc import toc
rows=json.load(open(WEB+'bow/g8-science.json'))['rows']; ids=[r['id'] for r in rows]; num=lambda n:'g8-science-%02d'%n
parts=[]
for b,m,label,cs,only in B:
  if m.startswith('@'):
    c,i=map(int,m[1:].split('.')); m=next(x[2] for x in toc(b) if x[0]==c and x[1]==i)
  t,miss=take(sec(b,m),only); t=fix(t)
  if miss: print('!! heading not found',label,miss)
  if len(t)<400: print('!! short',label,len(t))
  parts.append(dict(src=b,at=label,**{'for':[num(c) for c in cs]},text=t))
for s,label,cs,url,t in N: parts.append(dict(src=s,at=label,url=url,**{'for':[num(c) for c in cs]},text=t))
have={i for p in parts for i in p['for']}; print('without:',[i for i in ids if i not in have]); assert have<=set(ids)
used={p['src'] for p in parts}
os.makedirs(WEB+'refs',exist_ok=True)
json.dump(dict(sources={k:v for k,v in SRC.items() if k in used},parts=parts,exemplars=[{'at':a,'url':G%i,'for':[num(c) for c in cs]} for a,i,cs in LE]),open(WEB+'refs/g8-science.json','w'),ensure_ascii=False,indent=1)
print(len(parts),'parts',sum(len(p['text']) for p in parts),'characters'); [print(len(p['text']),p['src'],p['at']) for p in parts]
