import './aufbau-snake.css';

type Orbital = { label: string; capacity: number };
type Target = { number: number; symbol: string; name: string };
const ORBITALS: Orbital[] = [
  {label:'1s',capacity:2},{label:'2s',capacity:2},{label:'2p',capacity:6},{label:'3s',capacity:2},
  {label:'3p',capacity:6},{label:'4s',capacity:2},{label:'3d',capacity:10},{label:'4p',capacity:6},
  {label:'5s',capacity:2},{label:'4d',capacity:10},{label:'5p',capacity:6},{label:'6s',capacity:2},
  {label:'4f',capacity:14},{label:'5d',capacity:10},{label:'6p',capacity:6},{label:'7s',capacity:2},
  {label:'5f',capacity:14},{label:'6d',capacity:10},{label:'7p',capacity:6}
];
const RAW='H:Hydrogen|He:Helium|Li:Lithium|Be:Beryllium|B:Boron|C:Carbon|N:Nitrogen|O:Oxygen|F:Fluorine|Ne:Neon|Na:Sodium|Mg:Magnesium|Al:Aluminium|Si:Silicon|P:Phosphorus|S:Sulfur|Cl:Chlorine|Ar:Argon|K:Potassium|Ca:Calcium|Sc:Scandium|Ti:Titanium|V:Vanadium|Cr:Chromium|Mn:Manganese|Fe:Iron|Co:Cobalt|Ni:Nickel|Cu:Copper|Zn:Zinc|Ga:Gallium|Ge:Germanium|As:Arsenic|Se:Selenium|Br:Bromine|Kr:Krypton|Rb:Rubidium|Sr:Strontium|Y:Yttrium|Zr:Zirconium|Nb:Niobium|Mo:Molybdenum|Tc:Technetium|Ru:Ruthenium|Rh:Rhodium|Pd:Palladium|Ag:Silver|Cd:Cadmium';
const ELEMENTS:Target[]=RAW.split('|').map((v,i)=>{const [symbol,name]=v.split(':');return {number:i+1,symbol,name};});
const SUPER=['⁰','¹','²','³','⁴','⁵','⁶','⁷','⁸','⁹','¹⁰','¹¹','¹²','¹³','¹⁴'];
const ROUND_RANGES:Array<[number,number]>=[[1,5],[6,10],[11,15],[16,20],[21,25],[26,30],[31,35],[36,40],[41,45],[46,50]];
const LEVEL_POOLS_KEY='aufbauChallengeLevelPoolsV2';
type LevelPools=number[][];
function createLevelPools():LevelPools{
 return ROUND_RANGES.map(([min,max])=>shuffle(Array.from({length:max-min+1},(_,index)=>min+index)));
}
function loadLevelPools():LevelPools{
 try{
  const saved=JSON.parse(localStorage.getItem(LEVEL_POOLS_KEY)||'null');
  if(Array.isArray(saved)&&saved.length===ROUND_RANGES.length&&saved.every((pool,index)=>{
   const [min,max]=ROUND_RANGES[index];
   return Array.isArray(pool)&&pool.every((number:unknown)=>Number.isInteger(number)&&(number as number)>=min&&(number as number)<=max)&&new Set(pool).size===pool.length;
  }))return saved as LevelPools;
 }catch{}
 return createLevelPools();
}
let levelPools:LevelPools=loadLevelPools();
function nextGameSequence():number[]{
 const sequence=ROUND_RANGES.map(([min,max],index)=>{
  if(!levelPools[index].length)levelPools[index]=shuffle(Array.from({length:max-min+1},(_,offset)=>min+offset));
  return levelPools[index].pop()!;
 });
 try{localStorage.setItem(LEVEL_POOLS_KEY,JSON.stringify(levelPools));}catch{}
 return sequence;
}
function shuffle<T>(a:T[]):T[]{const r=[...a];for(let i=r.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[r[i],r[j]]=[r[j],r[i]];}return r;}
function buildSequence(z:number):string[]{let n=z;const out:string[]=[];for(const o of ORBITALS){if(n<=0)break;const e=Math.min(n,o.capacity);n-=e;out.push(o.label+SUPER[e]);}return out;}

export function initAufbauSnake():void{
 const controls=document.querySelector('.controls');if(!controls||document.getElementById('aufbau-snake-entry'))return;
 const game=document.createElement('section');game.id='aufbau-snake';game.className='snake-game';game.hidden=true;
 game.innerHTML=`
 <div class="snake-game-topbar"><strong>AUFBAU CHALLENGE</strong><button type="button" class="snake-exit" id="snake-exit">✕ Exit</button></div>
 <div class="snake-hud">
  <div class="snake-target-card"><span>TARGET ELEMENT · ATOMIC NO.</span><strong id="snake-target">Press Start</strong><b id="snake-target-name"></b></div>
  <div><span>LEVEL</span><strong id="snake-round">— / 10</strong></div>
  <div><span>SCORE</span><strong id="snake-score">0</strong></div>
  <div class="snake-time-card"><span>TIME</span><strong id="snake-time">10:00</strong></div>
  <div class="snake-best-card"><span>PERSONAL BEST</span><strong id="snake-best">0</strong></div>
 </div>
 <div class="snake-sequence"><div class="snake-clue-row"><span>ASSEMBLED SUBSHELLS · AUFBAU ORDER</span><button type="button" id="snake-clue-toggle" aria-pressed="false">Hint</button></div><div id="snake-progress">Subshells appear here as you assemble them.</div></div>
 <div class="snake-arena-wrap"><div class="field-instruction">TAP THE SUBSHELLS IN AUFBAU ORDER · AVOID THE DECOYS</div><div id="subshell-field" class="subshell-field" aria-label="Randomly positioned subshell choices"></div></div>
 <p class="snake-feedback" id="snake-feedback" aria-live="polite">Choose Start game when you're ready.</p>
 <div id="snake-overlay" class="snake-overlay"><div class="snake-overlay-card"><h3 id="snake-overlay-title">Ready to play?</h3><p id="snake-overlay-copy">Each level shows every required subshell once plus 10 decoys. Tap the correct subshells in Aufbau order.</p><button type="button" id="snake-start" class="snake-start">Start game</button></div></div>
`;
 controls.insertAdjacentElement('afterend',game);
 const table=document.querySelector('.table-panel') as HTMLElement|null,details=document.querySelector('.details') as HTMLElement|null;
 const mode=document.getElementById('mode') as HTMLSelectElement|null,search=document.getElementById('search') as HTMLInputElement|null,subwrap=document.getElementById('subwrap') as HTMLElement|null;
 if(!table||!details)return;
 const byId=(id:string)=>document.getElementById(id) as HTMLElement;
 const overlay=byId('snake-overlay'),start=byId('snake-start') as HTMLButtonElement,field=byId('subshell-field'),clueToggle=byId('snake-clue-toggle') as HTMLButtonElement;
 const feedback=byId('snake-feedback'),title=byId('snake-overlay-title'),copy=byId('snake-overlay-copy');
 let active=false,round=1,target=ELEMENTS[0],deck:number[]=[],required:string[]=[],collected:string[]=[];
 let score=0,timeLeft=600,timer=0,highScore=Number(localStorage.getItem('aufbauSnakeHighScore')||0);
 let gameOver=false,victory=false,clueVisible=false,locked=false;
 const expected=()=>required[collected.length]||'';
 let feedbackAudio:AudioContext|null=null;
 const playFeedbackSound=(kind:'correct'|'wrong'):void=>{
  try{
   const AudioContextType=window.AudioContext||(window as typeof window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
   if(!AudioContextType)return;
   feedbackAudio??=new AudioContextType();
   const context=feedbackAudio;
   if(context.state==='suspended')void context.resume();
   const now=context.currentTime;
   if(kind==='correct'){
    const master=context.createGain();master.gain.setValueAtTime(.0001,now);master.gain.exponentialRampToValueAtTime(.16,now+.012);master.gain.exponentialRampToValueAtTime(.0001,now+.72);master.connect(context.destination);
    [880,1320,1760].forEach((frequency,index)=>{const oscillator=context.createOscillator();const gain=context.createGain();oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,now);gain.gain.setValueAtTime(index===0?.55:.22,now);gain.gain.exponentialRampToValueAtTime(.0001,now+.62-index*.08);oscillator.connect(gain);gain.connect(master);oscillator.start(now);oscillator.stop(now+.68);});
   }else{
    const master=context.createGain();master.gain.setValueAtTime(.0001,now);master.gain.exponentialRampToValueAtTime(.34,now+.018);master.gain.exponentialRampToValueAtTime(.0001,now+.48);master.connect(context.destination);
    const duration=.38,buffer=context.createBuffer(1,Math.floor(context.sampleRate*duration),context.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++){const fade=1-i/data.length;data[i]=(Math.random()*2-1)*fade*fade;}
    const noise=context.createBufferSource();noise.buffer=buffer;const filter=context.createBiquadFilter();filter.type='lowpass';filter.frequency.setValueAtTime(1500,now);filter.frequency.exponentialRampToValueAtTime(180,now+.4);noise.connect(filter);filter.connect(master);noise.start(now);noise.stop(now+duration);
    const thump=context.createOscillator();const thumpGain=context.createGain();thump.type='sine';thump.frequency.setValueAtTime(115,now);thump.frequency.exponentialRampToValueAtTime(42,now+.28);thumpGain.gain.setValueAtTime(.65,now);thumpGain.gain.exponentialRampToValueAtTime(.0001,now+.3);thump.connect(thumpGain);thumpGain.connect(master);thump.start(now);thump.stop(now+.31);
   }
  }catch{}
 };
 const clearProgress=():void=>{try{localStorage.removeItem('aufbauChallengeProgressV1');}catch{}};
 clearProgress();
 const runTimer=():void=>{
  window.clearInterval(timer);
  timer=window.setInterval(()=>{if(!active||gameOver||victory)return;timeLeft=Math.max(0,timeLeft-1);hud();if(timeLeft<=0)endGame('Time is up!');},1000);
 };
 function hud():void{
  byId('snake-round').textContent=round+' / 10';byId('snake-target').textContent=target.symbol+' · #'+target.number;byId('snake-target-name').textContent=target.name;
  byId('snake-time').textContent=String(Math.floor(timeLeft/60)).padStart(2,'0')+':'+String(timeLeft%60).padStart(2,'0');byId('snake-time').classList.toggle('snake-low-time',timeLeft<=10);
  byId('snake-score').textContent=String(score);byId('snake-best').textContent=String(highScore);
  const progress=byId('snake-progress');progress.innerHTML='';
  if(!collected.length)progress.textContent='Correct subshells will assemble here.';
  collected.forEach((token,index)=>{const chip=document.createElement('span');chip.className='snake-token-chip orbital-'+token[0];chip.textContent=token;chip.setAttribute('aria-label','Subshell '+(index+1)+': '+token);progress.append(chip);});
  if(clueVisible&&expected()){const hint=document.createElement('span');hint.className='snake-token-next';hint.textContent='NEXT: '+expected();progress.append(hint);}
 }
 function saveBest():void{if(score>highScore){highScore=score;try{localStorage.setItem('aufbauSnakeHighScore',String(highScore));}catch{}}hud();}
 function showOverlay(h:string,m:string,b:string):void{title.textContent=h;copy.textContent=m;start.textContent=b;overlay.hidden=false;}
 function endGame(message:string):void{
  window.clearInterval(timer);gameOver=true;locked=true;saveBest();
  const correct=expected();
  const answerText=correct?' The correct next subshell was '+correct+'.':' No further subshell was required.';
  feedback.textContent=message+' You completed '+(round-1)+' of 10 levels.'+answerText;
  clearProgress();
  window.setTimeout(()=>showOverlay('Game over',message+' You completed '+(round-1)+' of 10 levels.'+answerText+' Review the Aufbau order and try again.','Try again'),650);
 }
 function finishLevel():void{
  locked=true;
  if(round===10){victory=true;window.clearInterval(timer);clearProgress();saveBest();feedback.textContent='All ten levels completed!';showOverlay('You win! 🏆','You completed all 10 levels and assembled every electron configuration correctly.','Play again');return;}
  feedback.textContent='Level '+round+' completed! Great work.';
  const [nextMin,nextMax]=ROUND_RANGES[round];
  showOverlay('Level '+round+' complete!','Next level selects a random element with atomic number '+nextMin+'–'+nextMax+'.','Continue to level '+(round+1));
 }
 function placeRandomly(buttons:HTMLButtonElement[]):void{
  const width=field.clientWidth;
  const height=field.clientHeight;
  if(!width||!height)return;
  const sample=buttons[0]?.getBoundingClientRect();
  const tileWidth=sample?.width||42;
  const tileHeight=sample?.height||42;
  const gap=8;
  const padding=4;
  const placed:Array<{x:number;y:number}>=[];

  buttons.forEach(button=>{
   let point:{x:number;y:number}|null=null;
   for(let attempt=0;attempt<250;attempt++){
    const x=padding+Math.random()*Math.max(0,width-tileWidth-padding*2);
    const y=padding+Math.random()*Math.max(0,height-tileHeight-padding*2);
    const overlaps=placed.some(other=>
     x<other.x+tileWidth+gap&&x+tileWidth+gap>other.x&&
     y<other.y+tileHeight+gap&&y+tileHeight+gap>other.y
    );
    if(!overlaps){point={x,y};break;}
   }
   if(!point){
    const columns=Math.max(1,Math.floor((width-padding*2+gap)/(tileWidth+gap)));
    const cells:Array<{x:number;y:number}>=[];
    const rows=Math.ceil(buttons.length/columns);
    for(let row=0;row<rows;row++){
     for(let column=0;column<columns;column++){
      cells.push({x:padding+column*(tileWidth+gap),y:padding+row*(tileHeight+gap)});
     }
    }
    const available=shuffle(cells.filter(cell=>
     cell.x+tileWidth<=width-padding&&cell.y+tileHeight<=height-padding&&
     !placed.some(other=>Math.abs(cell.x-other.x)<tileWidth+gap&&Math.abs(cell.y-other.y)<tileHeight+gap)
    ));
    point=available[0]||{x:padding,y:padding};
   }
   placed.push(point);
   button.style.left=point.x+'px';
   button.style.top=point.y+'px';
   button.style.setProperty('--wiggle-delay',(-Math.random()*2.8).toFixed(2)+'s');
   button.style.setProperty('--wiggle-duration',(1.9+Math.random()*1.7).toFixed(2)+'s');
  });
 }
 function renderChoices():void{
  const decoys=new Set<string>(),requiredSet=new Set(required);
  ORBITALS.forEach(o=>{for(let n=1;n<=o.capacity;n++){const token=o.label+SUPER[n];if(!requiredSet.has(token))decoys.add(token);}});
  // Keep exactly one valid 1s distractor: the alternative occupancy (1s¹ or 1s²).
  const requiredOneS=required.find(token=>token.startsWith('1s'));
  const oneSDistractor=requiredOneS==='1s'+SUPER[1]?'1s'+SUPER[2]:requiredOneS==='1s'+SUPER[2]?'1s'+SUPER[1]:'';
  decoys.delete('1s'+SUPER[1]);
  decoys.delete('1s'+SUPER[2]);
  const oneSDistractors=oneSDistractor?[oneSDistractor]:[];

  // Add exactly one 2s alternative when a 2s¹ or 2s² subshell is required.
  const requiredTwoS=required.find(token=>token.startsWith('2s'));
  const twoSDistractor=requiredTwoS==='2s'+SUPER[1]?'2s'+SUPER[2]:requiredTwoS==='2s'+SUPER[2]?'2s'+SUPER[1]:'';
  decoys.delete('2s'+SUPER[1]);
  decoys.delete('2s'+SUPER[2]);
  const twoSDistractors=twoSDistractor?[twoSDistractor]:[];

  // Add one random 2p¹–2p⁶ distractor, never matching the required 2p occupancy.
  const requiredTwoP=required.find(token=>token.startsWith('2p'));
  const twoPOptions=Array.from({length:6},(_,index)=>'2p'+SUPER[index+1]).filter(token=>token!==requiredTwoP);
  const twoPDistractor=twoPOptions[Math.floor(Math.random()*twoPOptions.length)];
  for(let exponent=1;exponent<=6;exponent++)decoys.delete('2p'+SUPER[exponent]);
  const twoPDistractors=twoPDistractor?[twoPDistractor]:[];

  const choices=shuffle([...required.filter(token=>!collected.includes(token)),...shuffle([...decoys]).slice(0,10),...oneSDistractors,...twoSDistractors,...twoPDistractors]);
  field.innerHTML='';
  const buttons=choices.map(token=>{
   const button=document.createElement('button');button.type='button';button.className='subshell-choice orbital-'+token[0];button.textContent=token;
   button.setAttribute('aria-label','Choose subshell '+token);button.addEventListener('click',()=>choose(token,button));field.append(button);return button;
  });
  placeRandomly(buttons);clueToggle.setAttribute('aria-pressed',String(clueVisible));
 }
 function beginLevel():void{locked=false;target=ELEMENTS[deck[round-1]-1];required=buildSequence(target.number);collected=[];feedback.textContent='Build the electron configuration for '+target.name+'.';overlay.hidden=true;hud();renderChoices();}
 async function choose(token:string,button:HTMLButtonElement):Promise<void>{
  if(locked||gameOver||victory||!active||!overlay.hidden)return;
  if(token!==expected()){
   playFeedbackSound('wrong');
   locked=true;
   const rect=button.getBoundingClientRect();
   button.classList.add('choice-exploding');
   field.querySelectorAll('button').forEach(item=>(item as HTMLButtonElement).disabled=true);
   if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    const burst=document.createElement('div');
    burst.className='subshell-explosion';
    burst.setAttribute('aria-hidden','true');
    burst.style.left=(rect.left+rect.width/2)+'px';
    burst.style.top=(rect.top+rect.height/2)+'px';
    document.body.append(burst);
    window.setTimeout(()=>burst.remove(),760);
   }
   feedback.textContent='Incorrect subshell! '+token+' exploded.';
   endGame('Incorrect subshell — '+token+' exploded.');return;
  }
  locked=true;
  playFeedbackSound('correct');
  const sourceRect=button.getBoundingClientRect();
  button.disabled=true;button.setAttribute('aria-hidden','true');
  collected.push(token);score+=1;hud();
  const destination=byId('snake-progress').lastElementChild as HTMLElement|null;
  if(destination&&typeof button.animate==='function'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   const targetRect=destination.getBoundingClientRect();
   const ghost=document.createElement('span');
   ghost.className='subshell-flight orbital-'+token[0];
   ghost.textContent=token;
   ghost.setAttribute('aria-hidden','true');
   ghost.style.left=sourceRect.left+'px';ghost.style.top=sourceRect.top+'px';
   ghost.style.width=sourceRect.width+'px';ghost.style.height=sourceRect.height+'px';
   document.body.append(ghost);
   const dx=targetRect.left+targetRect.width/2-(sourceRect.left+sourceRect.width/2);
   const dy=targetRect.top+targetRect.height/2-(sourceRect.top+sourceRect.height/2);
   // Fade and shrink the original tile at the same time the flying copy leaves it,
   // so it visually transfers from the field instead of remaining behind.
   button.style.animation='none';
   const sourceExit=button.animate([
    {transform:'scale(1)',opacity:1,filter:'brightness(1)'},
    {transform:'scale(.72)',opacity:.55,filter:'brightness(1.35)',offset:.45},
    {transform:'scale(.18)',opacity:0,filter:'brightness(1.8)'}
   ],{duration:560,easing:'cubic-bezier(.2,.75,.25,1)',fill:'forwards'});
   try{
    await Promise.all([
     ghost.animate([
      {transform:'translate(0,0) scale(1)',opacity:1},
      {transform:`translate(${dx*.58}px,${dy*.58}px) scale(1.18)`,opacity:1,offset:.68},
      {transform:`translate(${dx}px,${dy}px) scale(.58)`,opacity:.15}
     ],{duration:560,easing:'cubic-bezier(.2,.75,.25,1)',fill:'forwards'}).finished,
     sourceExit.finished
    ]);
   }catch{}
   ghost.remove();
  }
  button.classList.add('choice-assembled');
  if(!expected()){
   field.querySelectorAll('button').forEach(item=>(item as HTMLButtonElement).disabled=true);
   finishLevel();return;
  }
  locked=false;
  feedback.textContent='Correct! '+token+' flew into the assembled subshells. Find the next subshell.';
 }
 function startGame():void{
  window.clearInterval(timer);clearProgress();round=1;score=0;timeLeft=600;gameOver=false;victory=false;
  // Draw from a persistent bag of 100 unique ten-level sequences; no sequence repeats until the bag is exhausted.
  deck=nextGameSequence();
  active=true;beginLevel();runTimer();
 }
 let gameHistoryEntry=false;
 function requestGameOrientation():void{
  const orientation=(screen as Screen & {orientation?:ScreenOrientation}).orientation as (ScreenOrientation & {lock?:(value:string)=>Promise<void>})|undefined;
  try{
   const request=orientation?.lock?.('landscape');
   request?.catch(()=>{});
  }catch{}
 }
 function openGame():void{
  if(active)return;
  try{
   history.pushState({appView:true,gameView:true,mode:mode?.value??'default'},'','#game');
   gameHistoryEntry=true;
  }catch{
   gameHistoryEntry=false;
  }
  active=true;document.body.classList.add('aufbau-playing');
  game.hidden=false;game.classList.add('game-fullscreen');table.hidden=true;details.hidden=true;
  if(mode)mode.disabled=true;if(search)search.disabled=true;if(subwrap)subwrap.hidden=true;
  if(!required.length)showOverlay('Ready to play?','Each level shows every required subshell once plus 10 decoys. Tap the correct subshells in Aufbau order.','Start game');
  else if(!gameOver&&!victory){locked=false;overlay.hidden=false;}
  window.scrollTo(0,0);
 }
 function closeGame(fromBack=false):void{
  if(!fromBack&&gameHistoryEntry){history.back();return;}
  gameHistoryEntry=false;active=false;window.clearInterval(timer);
  clearProgress();round=1;score=0;timeLeft=600;gameOver=false;victory=false;clueVisible=false;locked=false;deck=[];required=[];collected=[];target=ELEMENTS[0];hud();field.innerHTML='';
  document.body.classList.remove('aufbau-playing');
  game.hidden=true;game.classList.remove('game-fullscreen');
  table.hidden=false;details.hidden=false;if(mode)mode.disabled=false;if(search)search.disabled=false;
  if(subwrap&&mode?.value==='reactivity')subwrap.hidden=false;
  const home=document.getElementById('home-screen');
  const workspace=document.getElementById('app-workspace');
  if(home&&workspace){workspace.hidden=true;home.hidden=false;}
  if(fromBack){history.replaceState({homeView:true},'','#home');}
  const orientation=(screen as Screen & {orientation?:ScreenOrientation}).orientation as (ScreenOrientation & {unlock?:()=>void})|undefined;
  try{orientation?.unlock?.();}catch{}
  window.scrollTo(0,0);
 }
 window.addEventListener('popstate',()=>{if(active&&gameHistoryEntry)closeGame(true);});
 document.addEventListener('open-aufbau-game',openGame);byId('snake-exit').addEventListener('click',()=>closeGame());
 start.addEventListener('click',()=>{if(gameOver||victory||!required.length){startGame();return;}if(locked&&round<10){round+=1;beginLevel();}else if(required.length){overlay.hidden=true;locked=false;runTimer();}});
 clueToggle.addEventListener('click',()=>{clueVisible=!clueVisible;clueToggle.textContent=clueVisible?'Hide next subshell':'Show next subshell';hud();});
 window.addEventListener('beforeunload',()=>{clearProgress();window.clearInterval(timer);});
}
