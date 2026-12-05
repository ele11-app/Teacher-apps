import './styles.css';
import { initAufbauSnake } from './aufbau-snake';
import { initBuildAtom } from './build-atom';
import raw from './elements.txt?raw';
const E=raw.trim().split('|').map((v,i)=>{let [s,name]=v.split(':');return {n:i+1,s,name}});
// CIAAW 2024 standard atomic weights; bracketed values for elements without a standard atomic weight are representative mass numbers of selected nuclides.
const ATOMIC_MASS=[
"[1.00784–1.00811]","4.002602","[6.938–6.997]","9.0121831","[10.806–10.821]","[12.0096–12.0116]","[14.00643–14.00728]","[15.99903–15.99977]","18.998403162","20.1797","22.98976928","[24.304–24.307]","26.9815384","[28.084–28.086]","30.973761998","[32.059–32.076]","[35.446–35.457]","[39.792–39.963]","39.0983","40.078","44.955907","47.867","50.9415","51.9961","54.938043","55.845","58.933194","58.6934","63.546","65.38","69.723","72.630","74.921595","78.971","[79.901–79.907]","83.798","85.4678","87.62","88.905838","91.222","92.90637","95.95","[98]","101.07","102.90549","106.42","107.8682","112.414","114.818","118.710","121.760","127.60","126.90447","131.293","132.90545196","137.327","138.90547","140.116","140.90766","144.242","[145]","150.36","151.964","157.249","158.925354","162.500","164.930329","167.259","168.934219","173.045","174.96669","178.486","180.94788","183.84","186.207","190.23","192.217","195.084","196.966570","200.592","[204.382–204.385]","[206.14–207.94]","208.98040","[209]","[210]","[222]","[223]","[226]","[227]","232.0377","231.03588","238.02891","[237]","[244]","[243]","[247]","[247]","[251]","[252]","[257]","[258]","[259]","[266]","[267]","[268]","[269]","[270]","[277]","[278]","[281]","[282]","[285]","[286]","[289]","[290]","[293]","[294]","[294]"
];
const row=[[1,2],[3,4,5,6,7,8,9,10],[11,12,13,14,15,16,17,18],Array.from({length:18},(_,i)=>19+i),Array.from({length:18},(_,i)=>37+i),[55,56,...Array.from({length:15},(_,i)=>72+i)],[87,88,...Array.from({length:15},(_,i)=>104+i)]],P={};row.forEach((a,p)=>a.forEach((n,i)=>P[n]=[p+1,p===0?(n===1?1:18):p===1||p===2?(i<2?i+1:i+11):i+1]));P[57]=[6,3];P[89]=[7,3];for(let n=72;n<=86;n++)P[n]=[6,n-68];for(let n=104;n<=118;n++)P[n]=[7,n-100];for(let n=58;n<=71;n++)P[n]=[8,n-54];for(let n=90;n<=103;n++)P[n]=[9,n-86];
const F=e=>e.n>=57&&e.n<=71?'Lanthanide':e.n>=89&&e.n<=103?'Actinide':[3,11,19,37,55,87].includes(e.n)?'Alkali metal':[4,12,20,38,56,88].includes(e.n)?'Alkaline earth':e.n===9||e.n===17||[35,53,85,117].includes(e.n)?'Halogen':[2,10,18,36,54,86,118].includes(e.n)?'Noble gas':e.n>=21&&e.n<=30||e.n>=39&&e.n<=48||e.n>=72&&e.n<=80||e.n>=104&&e.n<=112?'Transition metal':[5,14,32,33,51,52,84].includes(e.n)?'Metalloid':e.n>=13&&e.n<=16?'Other nonmetal':'Other metal';
const CLASS={Metal:'#d97757',Metalloid:'#d6bd54',Nonmetal:'#5ca8cc'},CLASS_TYPE=e=>[5,14,32,33,51,52,84].includes(e.n)?'Metalloid':[1,2,6,7,8,9,10,15,16,17,18,34,35,36,53,54,85,86,117,118].includes(e.n)?'Nonmetal':'Metal';
const BLOCK_COLORS={'s-block':'#60a5fa','p-block':'#34d399','d-block':'#fbbf24','f-block':'#c084fc'};
function blockOf(e){let g=P[e.n]?.[1]||1;if(e.n>=57&&e.n<=71||e.n>=89&&e.n<=103)return'f-block';if(e.n===1||e.n===2||g<=2)return's-block';if(g>=3&&g<=12)return'd-block';return'p-block'}
function blockExplanation(e){let b=blockOf(e);if(b==='s-block')return'The s-block includes Groups 1 and 2, plus hydrogen and helium in this reference. Its highest-energy valence electrons occupy an s-subshell, which holds up to 2 electrons. Group 1 and 2 elements are commonly reactive metals.';if(b==='p-block')return'The p-block spans Groups 13–18, except helium is placed in the s-block. It can contain metals, metalloids, nonmetals, halogens, and noble gases. The p-subshell holds up to 6 electrons.';if(b==='d-block')return'The d-block occupies Groups 3–12 and is known as the transition metals. Filling d-orbitals can be associated with variable oxidation states and colorful compounds. A d-subshell holds up to 10 electrons.';return'The f-block is shown in the two rows below the main table: lanthanides and actinides. These inner transition elements involve filling f-orbitals; many are heavy, radioactive, or synthetic. An f-subshell holds up to 14 electrons.'}
const C=['#e3a05b','#d6c36b','#7ba9d8','#8bc7b4','#c5a1e5','#6ac7bc','#ed9c6c','#b6a0ef','#e78db8','#d78383','#8ba6b6'],FC={'Alkali metal':C[0],'Alkaline earth':C[1],'Transition metal':C[2],'Other metal':C[10],'Other nonmetal':C[5],'Metalloid':C[4],'Halogen':C[6],'Noble gas':C[7],'Lanthanide':C[8],'Actinide':C[9]},$=id=>document.getElementById(id);let mode='default',sub='metal',sel=11,q='';
const TREND_COLORS=['#3b82f6','#60a5fa','#cbd5e1','#fbbf24','#ea580c'];
function reactivityLevel(e){let [p,g]=P[e.n]||[1,1];if(e.n>=58&&e.n<=71)p=6;if(e.n>=90&&e.n<=103)p=7;let kind=CLASS_TYPE(e);if(kind==='Metal')return Math.max(0,Math.min(4,Math.round((((p-1)/6)*.55+((18-g)/17)*.45)*4)));if(kind==='Nonmetal')return Math.max(0,Math.min(4,Math.round((((7-p)/6)*.55+((g-1)/17)*.45)*4)));return -1}
function trendLevel(e){let [p,g]=P[e.n]||[1,1];if(e.n>=58&&e.n<=71)p=6;if(e.n>=90&&e.n<=103)p=7;let score=mode==='size'?((p-1)/6)*.55+((18-g)/17)*.45:((7-p)/6)*.55+((g-1)/17)*.45;return Math.max(0,Math.min(4,Math.round(score*4)))}
function atomicDiameter(e){let [p,g]=P[e.n]||[1,1];if(e.n>=57&&e.n<=71){p=6;g=e.n-54}if(e.n>=89&&e.n<=103){p=7;g=e.n-86}let trend=((p-1)/6)*.62+((18-g)/17)*.38;return Math.round(14+18*Math.max(0,Math.min(1,trend)))}
function V(e){let g=P[e.n]?.[1]||1;if(e.n===2)return'2';if(e.n<=2)return'1';if(e.n>=57&&e.n<=71||e.n>=89&&e.n<=103||g>=3&&g<=12)return'Variable';return''+(g<=2?g:g-10)}
const AUFBAU_ORBITALS=[['1s',2],['2s',2],['2p',6],['3s',2],['3p',6],['4s',2],['3d',10],['4p',6],['5s',2],['4d',10],['5p',6],['6s',2],['4f',14],['5d',10],['6p',6],['7s',2],['5f',14],['6d',10],['7p',6]];
function aufbauConfiguration(e){let remaining=e.n;return AUFBAU_ORBITALS.map(([orbital,capacity])=>{if(remaining<=0)return '';let count=Math.min(remaining,capacity);remaining-=count;return orbital+'<sup>'+count+'</sup>'}).filter(Boolean).join(' ')}
function orbitalDiagram(e){
let remaining=e.n;
return AUFBAU_ORBITALS.map(([orbital,capacity])=>{
if(remaining<=0)return '';
const count=Math.min(remaining,capacity);remaining-=count;
const boxCount=capacity/2;
let boxes='';
for(let i=0;i<boxCount;i++){
const up=i<count?'↑':'';
const down=i<Math.max(0,count-boxCount)?'↓':'';
boxes+='<span class="orbital-box" aria-label="'+(up&&down?'paired electrons':up?'one electron':'empty orbital')+'">'+(up||'·')+(down||'')+'</span>';
}
return '<div class="subshell-group"><span class="subshell-label">'+orbital+'</span><div class="orbital-boxes">'+boxes+'</div></div>';
}).filter(Boolean).join('');
}
function lewisStructure(e){
const group=P[e.n]?.[1]||1;
const valence=e.n===1?1:e.n===2?2:group<=2?group:group>=13?group-10:null;
if(valence===null||e.n>=57&&e.n<=71||e.n>=89&&e.n<=103){
return '<div class="lewis-not-applicable"><strong>No single standard Lewis dot symbol</strong><p>Transition metals and inner-transition elements can have variable valence and oxidation states. Showing one fixed number of dots could be misleading.</p></div>';
}
const sides=[
 [[44,16],[56,16]],
 [[84,44],[84,56]],
 [[56,84],[44,84]],
 [[16,56],[16,44]]
];
const dots:number[][]=[];
if(e.n===2){
 dots.push(sides[0][0],sides[0][1]);
}else{
 for(let i=0;i<valence;i++){
  const side=Math.floor(i%4);
  const dotOnSide=Math.floor(i/4);
  dots.push(sides[side][dotOnSide]);
 }
}
const circles=dots.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.2"/>').join('');
return '<div class="lewis-symbol-wrap"><svg class="lewis-symbol" viewBox="0 0 100 100" role="img" aria-label="'+e.name+' Lewis dot symbol with '+valence+' valence electron'+(valence===1?'':'s')+'"><text x="50" y="59" text-anchor="middle">'+e.s+'</text>'+circles+'</svg><div class="lewis-count">'+valence+' valence electron'+(valence===1?'':'s')+'</div></div>';
}
function info(e){
let [p,g]=P[e.n]||[1,1];
if(e.n>=58&&e.n<=71)p=6;
if(e.n>=90&&e.n<=103)p=7;
let txt=mode==='blocks'?blockExplanation(e):mode==='size'?'Atomic size generally decreases across a period and increases down a group.':mode==='ionization'?(e.s==='Cl'?'Chlorine generally has higher first ionization energy than sodium in Period 3.':'The trend has exceptions from subshell energies and electron pairing.'):mode==='reactivity'?(e.s==='K'?'Potassium commonly loses one valence electron to form K⁺ and is generally more reactive than sodium in comparable reactions.':sub==='lose'?'Metals commonly lose electrons and form cations.':'Many nonmetals gain or share electrons; not all form anions.'):'Valence electrons influence bonding; transition and f-block counts can be variable.';
$('detail').innerHTML=
'<div class="element-detail-heading"><h2><b>'+e.s+'</b> '+e.name+'</h2><span class="detail-family">'+F(e)+'</span></div>'+
'<div class="detail-grid">'+
'<section class="detail-card identity-card"><h3>Basic Information</h3><div class="detail-facts"><p><span>Atomic number</span><strong>'+e.n+'</strong></p><p class="atomic-mass-fact"><span>Atomic mass (u)</span><strong>'+ATOMIC_MASS[e.n-1]+'</strong></p><p><span>Group</span><strong>'+g+'</strong></p><p><span>Period</span><strong>'+p+'</strong></p>'+(mode==='blocks'?'<p><span>Block</span><strong>'+blockOf(e)+'</strong></p>':'')+'</div><p class="config-note">Standard atomic weights follow CIAAW 2024. Bracketed values are representative mass numbers for elements without a standard atomic weight; they are not average atomic masses.</p></section>'+
'<section class="detail-card valence-card"><h3>Valence Electrons</h3><p class="detail-value">'+V(e)+'</p><p class="detail-helper">Outer electrons involved in chemical bonding. Transition metals and f-block elements may show variable valence or oxidation states.</p></section>'+
'<section class="detail-card electron-config"><h3>Full Electron Configuration</h3><p class="aufbau-label">Aufbau filling order · neutral atom</p><p class="configuration">'+aufbauConfiguration(e)+'</p><p class="config-note">Electrons are added in the Aufbau sequence from lower to higher energy orbitals. This is the idealized Aufbau filling; some elements have experimentally observed ground-state exceptions.</p></section>'+
'<section class="detail-card lewis-card"><h3>Lewis Dot Structure</h3><p class="aufbau-label">Neutral atom · valence electrons shown as dots</p>'+lewisStructure(e)+'<p class="config-note">For main-group elements, dots show the representative valence electrons: one dot is placed on each side before dots are paired. A single fixed Lewis symbol is not generally used for transition and inner-transition elements because their valence behavior can vary.</p></section>'+
'<section class="detail-card orbital-card"><h3>Orbital Diagram</h3><p class="aufbau-label">Neutral atom · orbital boxes and electron arrows</p><div class="orbital-diagram">'+orbitalDiagram(e)+'</div><p class="config-note">Each box represents one orbital. Arrows represent electrons: ↑ and ↓ have opposite spins. Electrons occupy separate orbitals in the same subshell before pairing (Hund’s rule). This diagram follows the idealized Aufbau sequence; known ground-state exceptions may differ.</p></section>'+
'<section class="detail-card explanation-card"><h3>Element Notes</h3><p>'+txt+'</p></section>'+
'</div>';
}
function render(){let t=$('table');t.innerHTML='';for(let g=1;g<=18;g++){let h=document.createElement('span');h.className='grouphead';h.style.gridColumn=g+1;h.style.gridRow=1;h.textContent=g;t.append(h)}for(let p=1;p<=7;p++){let h=document.createElement('span');h.className='periodhead';h.style.gridColumn=1;h.style.gridRow=p+1;h.textContent=p;t.append(h)}
const arrows=document.createElementNS('http://www.w3.org/2000/svg','svg');arrows.setAttribute('class','continuation-arrows');arrows.setAttribute('aria-hidden','true');E.forEach(e=>{let [p,g]=P[e.n]||[1,1],b=document.createElement('button');if(e.n>=57&&e.n<=71){p=8;g=e.n-54}if(e.n>=89&&e.n<=103){p=9;g=e.n-86}b.className='el'+(mode==='size'?' atomic-size':'')+(mode==='valence'?' valence-view':'');b.style.gridColumn=g+1;b.style.gridRow=p+1;let c=FC[F(e)]||C[10];if(mode==='groups')c='hsl('+((g-1)*20)+',65%,70%)';if(mode==='classification')c=CLASS[CLASS_TYPE(e)];if(mode==='blocks')c=BLOCK_COLORS[blockOf(e)];if(mode==='periods'){const logicalPeriod=e.n>=57&&e.n<=71?6:e.n>=89&&e.n<=103?7:p;c='hsl('+logicalPeriod*45+',55%,75%)';}if(mode==='valence')c=C[Math.min(7,Math.max(0,(+V(e)||1)-1))];if(mode==='size'||mode==='ionization')c=TREND_COLORS[trendLevel(e)];if(mode==='size'){let diameter=atomicDiameter(e);b.style.width=diameter+'px';b.style.height=diameter+'px';b.style.minHeight='0';b.style.minWidth='0';b.style.justifySelf='center';b.style.alignSelf='center';b.style.borderRadius='50%';b.style.padding='1px';b.style.textAlign='center'}if(mode==='reactivity'){let kind=CLASS_TYPE(e),lev=reactivityLevel(e);c=kind==='Metalloid'?'#788492':sub==='metal'?(kind==='Metal'?['#dbeafe','#93c5fd','#60a5fa','#2563eb','#1e3a8a'][lev]:'#d1d5db'):(kind==='Nonmetal'?['#ffedd5','#fdba74','#fb923c','#ea580c','#9a3412'][lev]:'#d1d5db')}b.style.background=c;b.innerHTML='<span class="num">'+e.n+'</span><strong>'+e.s+'</strong><span class="nm">'+e.name+'</span>'+(mode==='valence'?'<span class="vcount">'+V(e)+'</span>':'');if(e.n===sel)b.classList.add('active');if(q&&!(e.name+' '+e.s+' '+e.n).toLowerCase().includes(q.toLowerCase()))b.classList.add('dim');b.onclick=()=>{sel=e.n;render();info(e)};t.append(b)});
function drawContinuationArrows(){
  const tableRect=t.getBoundingClientRect();
  const svgWidth=t.clientWidth,svgHeight=t.clientHeight;
  arrows.setAttribute('viewBox',`0 0 ${svgWidth} ${svgHeight}`);
  arrows.setAttribute('width',svgWidth);arrows.setAttribute('height',svgHeight);
  const tiles=t.querySelectorAll('.el');
  const paths=[[56,57],[88,89]].map(([from,to])=>{
    const a=tiles[from-1].getBoundingClientRect();
    const b=tiles[to-1].getBoundingClientRect();
    const x1=a.left+a.width*.72-tableRect.left;
    const y1=a.bottom-tableRect.top-1;
    const x2=b.left+b.width*.28-tableRect.left;
    const y2=b.top-tableRect.top+1;
    const midY=(y1+y2)/2;
    return `<path d="M ${x1} ${y1} C ${x1+12} ${y1+8}, ${x2-12} ${midY-5}, ${x2} ${y2}" marker-end="url(#continuation-arrow-head)"/>`;
  }).join('');
  arrows.innerHTML='<defs><marker id="continuation-arrow-head" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0 0 L5 2.5 L0 5 Z" fill="#f8d79c"/></marker></defs>'+paths;
  if(!arrows.isConnected)t.append(arrows);
}
drawContinuationArrows();
if(!window.__continuationArrowResize){window.__continuationArrowResize=true;window.addEventListener('resize',drawContinuationArrows)}
$('subwrap').hidden=mode!=='reactivity';let d={blocks:['Blocks of the periodic table','The table is divided into s, p, d, and f blocks according to the subshell in which the highest-energy valence electrons reside. Use the colors to locate each block, then select elements to read the block discussion. s: Groups 1–2 plus H and He (up to 2 electrons); p: Groups 13–18 (up to 6); d: Groups 3–12 (up to 10); f: lanthanides and actinides (up to 14).'],classification:['Metals, metalloids & nonmetals','Simple idea: metals are usually shiny and conduct heat and electricity; nonmetals often do not; metalloids have a mix of properties. This table highlights 7 metalloids, including polonium (Po). Many chemistry textbooks list 6: boron (B), silicon (Si), germanium (Ge), arsenic (As), antimony (Sb), and tellurium (Te). There is no single universally agreed count because the classification of elements near the metal–nonmetal boundary, especially polonium and astatine, varies by source.'],default:['Periodic patterns','Simple idea: the periodic table organizes elements by atomic number (number of protons). Patterns in rows and columns help us compare their properties.'],groups:['Explore groups','Simple idea: a group is a vertical column. Elements in the same group often behave similarly because their outer electrons are arranged in related ways.'],periods:['Explore periods','Simple idea: a period is a horizontal row. Moving across a row changes the number of protons and how electrons fill the same main energy level.'],valence:['Valence electrons','Simple idea: valence electrons are the outer electrons involved in bonding. They help determine how an atom reacts and what kinds of bonds it can form.'],size:['Atomic size trend','Circle diameter visualizes relative atomic radius: atoms generally get smaller across a row and larger down a column. Sizes are scaled to make the pattern visible; atomic-radius values vary by measurement method and chemical environment.'],ionization:['Ionization energy trend','Simple idea: ionization energy is the energy needed to remove an electron from a gaseous atom. It usually rises across a row and falls down a column.'],reactivity:['Reactivity trend','Simple idea: reactivity describes how readily an element takes part in a chemical reaction. Metals usually react by losing electrons; nonmetals often react by gaining or sharing electrons.']}[mode];$('heading').textContent=d[0];$('explain').textContent=d[1];$('arrows').textContent=mode==='blocks'?'Guide: Find the s-block on the left (with H and He), the d-block in the center, the p-block on the right, and the f-block in the two rows below. Ask: which subshell is being filled?':mode==='size'?'Circle size: across a period → generally smaller; down a group ↓ generally larger.':mode==='ionization'?'Trend: across a period → generally higher; down a group ↓ generally lower.':mode==='reactivity'?(sub==='metal'?'Metal reactivity: metals react by losing electrons. It generally increases down a group and decreases across a period. Blue gradient: lower → higher.':'Nonmetal reactivity: nonmetals often react by gaining or sharing electrons. It generally increases across a period and decreases down a group. Orange gradient: lower → higher.') :mode==='valence'?'Look at the outer electrons; they help explain bonding and reactions.':mode==='groups'?'Groups run vertically ↓.':mode==='periods'?'Periods run horizontally →.':'';$('caveat').innerHTML=mode==='blocks'?'Block names describe the subshell being filled, not a single chemical family. The f-block is displayed separately to keep the table compact.':mode==='reactivity'?'Color gradients are qualitative simplifications; actual reactivity depends on the substances and reaction conditions. Metalloids are gray.':mode==='classification'?'Educational sources: <a href="https://openstax.org/books/chemistry-atoms-first-2e/pages/18-3-structure-and-general-properties-of-the-metalloids" target="_blank" rel="noopener noreferrer">OpenStax Chemistry (six common metalloids)</a> · <a href="https://www.physicsclassroom.com/Chemistry-Tutorial/Matter/The-Periodic-Table" target="_blank" rel="noopener noreferrer">The Physics Classroom (notes classification varies; Po and At are disputed)</a>.':'';let l=$('legend');l.innerHTML='';let legend=mode==='classification'?CLASS:FC;if(mode==='blocks')legend=BLOCK_COLORS;if(mode==='size')legend={'Smaller atoms':'#3b82f6','Small–medium':'#60a5fa','Medium':'#cbd5e1','Medium–large':'#fbbf24','Larger atoms':'#ea580c'};if(mode==='ionization')legend={'Lower':'#3b82f6','Low–medium':'#60a5fa','Medium':'#cbd5e1','Medium–high':'#fbbf24','Higher':'#ea580c'};if(mode==='reactivity')legend=sub==='metal'?{'Lower metal reactivity':'#dbeafe','Low–medium':'#93c5fd','Medium':'#60a5fa','Medium–high':'#2563eb','Higher metal reactivity':'#1e3a8a','Nonmetals / metalloids':'#d1d5db'}:{'Lower nonmetal reactivity':'#ffedd5','Low–medium':'#fdba74','Medium':'#fb923c','Medium–high':'#ea580c','Higher nonmetal reactivity':'#9a3412','Metals / metalloids':'#d1d5db'};Object.entries(legend).forEach(([n,c])=>{let s=document.createElement('span');s.className='key';s.innerHTML='<i style="background:'+c+'"></i>'+n;l.append(s)})}
history.replaceState({homeView:true},'','#home');
const modeLabels=Array.from($('mode').options).map(option=>({value:option.value,label:option.textContent||option.value}));
const modeIcons={default:'⌂',groups:'▥',periods:'☷',classification:'◉',blocks:'▦',valence:'e⁻',size:'◌',ionization:'⚡',reactivity:'↗'};
const picker=document.createElement('div');picker.className='mode-picker';picker.innerHTML='<span class="mode-picker-label">CURRENT VIEW</span><button type="button" class="mode-picker-trigger" aria-expanded="false"><span class="mode-picker-icon">⌂</span><span class="mode-picker-current">Reset / Default View</span><span class="mode-picker-chevron">⌄</span></button><div class="mode-picker-menu" hidden><div class="mode-picker-menu-head"><strong>Choose a visualization</strong><span>Explore the same 118-element table in different ways.</span></div><div class="mode-picker-options"></div></div>';
$('mode').insertAdjacentElement('afterend',picker);$('mode').classList.add('mode-native-hidden');
const pickerTrigger=picker.querySelector('.mode-picker-trigger') as HTMLButtonElement;
const pickerMenu=picker.querySelector('.mode-picker-menu') as HTMLElement;
const pickerOptions=picker.querySelector('.mode-picker-options') as HTMLElement;
const syncPicker=()=>{const item=modeLabels.find(option=>option.value===mode)||modeLabels[0];picker.querySelector('.mode-picker-icon')!.textContent=modeIcons[mode]||'◉';picker.querySelector('.mode-picker-current')!.textContent=item.label;pickerOptions.querySelectorAll('button').forEach(button=>{const active=button.dataset.value===mode;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));});};
modeLabels.forEach(item=>{const button=document.createElement('button');button.type='button';button.className='mode-picker-option';button.dataset.value=item.value;button.innerHTML='<span class="mode-option-icon">'+(modeIcons[item.value]||'◉')+'</span><span class="mode-option-copy"><strong>'+item.label+'</strong><small>'+(item.value==='default'?'Return to the standard table':item.value==='blocks'?'Explore s, p, d and f blocks':item.value==='size'?'Compare relative atomic sizes':item.value==='ionization'?'See the energy needed to remove an electron':item.value==='reactivity'?'Explore metal and nonmetal reactivity':item.value==='valence'?'View outer-electron counts':item.value==='groups'?'Highlight vertical columns':item.value==='periods'?'Highlight horizontal rows':'Compare element classifications')+'</small></span><span class="mode-option-check">✓</span>';button.addEventListener('click',()=>{$('mode').value=item.value;$('mode').dispatchEvent(new Event('change'));pickerMenu.hidden=true;pickerTrigger.setAttribute('aria-expanded','false');});pickerOptions.append(button);});
pickerTrigger.addEventListener('click',()=>{pickerMenu.hidden=!pickerMenu.hidden;pickerTrigger.setAttribute('aria-expanded',String(!pickerMenu.hidden));});
document.addEventListener('click',event=>{if(!picker.contains(event.target as Node)){pickerMenu.hidden=true;pickerTrigger.setAttribute('aria-expanded','false');}});
$('mode').onchange=e=>{mode=e.target.value;if(mode==='reactivity'){sub='metal';$('sub').value='metal'}history.replaceState({mode,appView:true},'','#'+mode);render();info(E[sel-1]);syncPicker()};
syncPicker();
$('sub').onchange=e=>{sub=e.target.value;render();info(E[sel-1])};window.addEventListener('popstate',e=>{if(e.state&&e.state.appView){mode=e.state.mode||'default';$('mode').value=mode;render();info(E[sel-1])}});$('search').oninput=e=>{q=e.target.value;let f=E.find(x=>x.s.toLowerCase()===q.toLowerCase()||x.name.toLowerCase().includes(q.toLowerCase())||String(x.n)===q);if(f)sel=f.n;render();if(f)info(f)};render();info(E[sel-1]);
initAufbauSnake();
initBuildAtom();