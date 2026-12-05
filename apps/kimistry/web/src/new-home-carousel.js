/* New five-destination carousel; animation values follow the supplied code. */
(() => {
  const home = document.getElementById('home-screen');
  if (!home) return;
  const destinations = [
    { icon:'📜', tag:'History', title:'History of the Periodic Table', desc:'Meet the scientists who shaped the periodic table', page:'history' },
    { icon:'⚛️', tag:'Atomic Theory', title:'Historical Development of Atomic Models', desc:'Discover how atomic theory evolved', page:'atomic-models' },
    { icon:'🧪', tag:'Explore', title:'Explore the Elements', desc:'All 118 elements and periodic trends', page:'table' },
    { icon:'⚡', tag:'Challenge', title:'Electron Quest', desc:'Explore, build, and master electron configurations', page:'games' },
    { icon:'🔬', tag:'Build', title:'Build an Atom', desc:'Drag protons, neutrons, and electrons', page:'build-atom' },
    { icon:'⚗️', tag:'Creator', title:'About the Creator', desc:'Meet the person behind Kimistry', page:'creator' }
  ];
  const root = document.createElement('div');
  root.className = 'new-carousel-root';
  root.innerHTML = '<div class="new-carousel-ambient" aria-hidden="true"></div><header class="new-carousel-header"><div class="new-carousel-title">Kimistry Explorer</div></header><div class="new-carousel-wrap"><div class="new-carousel-container" id="new-carousel"><div class="new-carousel-track" id="new-track"></div></div></div><div class="new-carousel-indicators" id="new-indicators"></div>';
  home.prepend(root);
  const ambient = root.querySelector('.new-carousel-ambient');
  for (let i=0;i<25;i++) {
    const dot=document.createElement('span'),size=Math.random()*3+1;
    dot.style.width=dot.style.height=size+'px';
    dot.style.left=Math.random()*100+'%';
    dot.style.animationDuration=(12+Math.random()*18)+'s';
    dot.style.animationDelay=(Math.random()*15)+'s';
    dot.style.opacity=String(.2+Math.random()*.5);
    ambient.appendChild(dot);
  }
  const TOTAL=destinations.length,track=root.querySelector('#new-track'),carousel=root.querySelector('#new-carousel');
  const indicatorsEl=root.querySelector('#new-indicators');
  const decor='<svg class="new-card-decor top-right" width="180" height="180" viewBox="0 0 180 180"><circle cx="90" cy="90" r="90" fill="white"/><circle cx="90" cy="90" r="60" fill="white" opacity=".5"/></svg><svg class="new-card-decor bottom-left" width="140" height="140" viewBox="0 0 140 140"><path d="M70 10 L130 70 L70 130 L10 70 Z" fill="white"/></svg><svg class="new-card-decor top-left" width="80" height="80" viewBox="0 0 80 80"><circle cx="40" cy="40" r="30" fill="white"/></svg>';
  destinations.forEach((data,i)=>{
    const card=document.createElement('div');
    card.className='new-dest-card card-'+(i+1);card.dataset.index=i;
    card.innerHTML='<div class="new-card-bg">'+decor+'</div><div class="new-card-icon">'+data.icon+'</div><div class="new-card-content"><div class="new-card-title">'+data.title+'</div><div class="new-card-desc">'+data.desc+'</div></div>';
    track.appendChild(card);
    const dot=document.createElement('button');dot.className='new-carousel-indicator'+(i===0?' active':'');dot.dataset.index=i;dot.setAttribute('aria-label','Go to '+data.title);
    dot.addEventListener('click',()=>{if(!isDragging)goToCard(i);});indicatorsEl.appendChild(dot);
  });
  const cards=Array.from(track.querySelectorAll('.new-dest-card')),indicators=Array.from(indicatorsEl.children);
  const mod=(n,m)=>((n%m)+m)%m;
  const shortestDelta=(from,to)=>{let d=mod(to-from,TOTAL);if(d>TOTAL/2)d-=TOTAL;return d;};
  function getCardTransform(relOffset){
    const absOffset=Math.abs(relOffset),translateX=relOffset*220,translateZ=-absOffset*160,rotateY=relOffset*-28;
    let scale=1-absOffset*.15,opacity=1-absOffset*.28;if(absOffset>2)opacity=0;
    return {translateX,translateZ,rotateY,scale:Math.max(scale,.5),opacity:Math.max(opacity,0)};
  }
  function render(offset){
    cards.forEach((card,i)=>{
      let relOffset=i-offset;relOffset=mod(relOffset+TOTAL/2,TOTAL)-TOTAL/2;
      const t=getCardTransform(relOffset);
      card.style.transform='translate(-50%,-50%) translateX('+t.translateX+'px) translateZ('+t.translateZ+'px) rotateY('+t.rotateY+'deg) scale('+t.scale+')';
      card.style.opacity=t.opacity;card.style.zIndex=Math.round(100-Math.abs(relOffset)*10);
      if(Math.abs(relOffset)<.3){card.classList.add('center-card');card.style.filter='brightness(1)';}
      else{card.classList.remove('center-card');card.style.filter='brightness('+Math.max(.4,.7-Math.abs(relOffset)*.1)+')';}
    });
    const center=mod(Math.round(offset),TOTAL);
    indicators.forEach((dot,i)=>dot.classList.toggle('active',i===center));

  }
  let animationId=null,rawOffset=0,currentIndex=0,isDragging=false,dragMoved=false,startX=0,startOffset=0,dragVelocity=0,lastTime=0,lastRawOffset=0,pointerDownTime=0,pointerDownPos={x:0,y:0};
  function cancelAnimation(){if(animationId){cancelAnimationFrame(animationId);animationId=null;}}
  function goToCard(index){
    cancelAnimation();const target=mod(index,TOTAL),start=startOffsetSafe(),delta=shortestDelta(start,target),distance=Math.abs(delta),duration=Math.max(280,Math.min(650,distance*320)),startTime=performance.now();currentIndex=target;
    function animate(now){const p=Math.min((now-startTime)/duration,1),e=1-Math.pow(1-p,3),current=start+delta*e;rawOffset=current;render(current);if(p<1)animationId=requestAnimationFrame(animate);else{animationId=null;rawOffset=target;render(target);}}
    animationId=requestAnimationFrame(animate);
  }
  function startOffsetSafe(){return rawOffset;}
  function snapTo(target,duration){
    cancelAnimation();const start=rawOffset,delta=shortestDelta(start,target),startTime=performance.now();
    function animate(now){const p=Math.min((now-startTime)/duration,1),e=p===1?1:1-Math.pow(2,-10*p),value=start+delta*e;rawOffset=value;render(value);if(p<1)animationId=requestAnimationFrame(animate);else{animationId=null;rawOffset=target;render(target);}}
    animationId=requestAnimationFrame(animate);
  }
  let openingCard=false;
  function openDestination(index){
    const page=destinations[index].page;
    if(page==='history'){home.hidden=true;document.getElementById('app-workspace').hidden=true;document.getElementById('atomic-models-screen').hidden=true;document.getElementById('history-screen').hidden=false;history.pushState({historyView:true},'','#history');window.scrollTo(0,0);return;}
    if(page==='atomic-models'){home.hidden=true;document.getElementById('app-workspace').hidden=true;document.getElementById('history-screen').hidden=true;document.getElementById('atomic-models-screen').hidden=false;history.pushState({atomicModelsView:true},'','#atomic-models');window.scrollTo(0,0);return;}
    if(page==='creator'){home.hidden=true;document.getElementById('app-workspace').hidden=true;document.getElementById('history-screen').hidden=true;document.getElementById('atomic-models-screen').hidden=true;document.getElementById('creator-screen').hidden=false;history.pushState({creatorView:true},'','#creator');window.scrollTo(0,0);return;}
    if(page==='table'){home.hidden=true;document.getElementById('app-workspace').hidden=false;history.pushState({workspaceView:true},'','#table');window.scrollTo(0,0);return;}
    if(page==='games'){home.hidden=true;document.getElementById('app-workspace').hidden=false;history.pushState({workspaceView:true},'','#table');requestAnimationFrame(()=>document.dispatchEvent(new Event('open-aufbau-game')));return;}
    if(page==='build-atom'){requestAnimationFrame(()=>document.dispatchEvent(new Event('open-build-atom-game')));}
  }
  function playOpenTransition(card,index){
    if(openingCard)return;
    openingCard=true;
    cancelAnimation();
    root.classList.add('is-opening');
    carousel.classList.add('opening');
    card.classList.add('opening-card');
    window.setTimeout(()=>openDestination(index),460);
  }
  function resetOpenTransition(){
    if(!openingCard && !carousel.classList.contains('opening'))return;
    openingCard=false;
    root.classList.remove('is-opening');
    carousel.classList.remove('opening');
    cards.forEach(card=>card.classList.remove('opening-card'));
    render(rawOffset);
  }
  const homeVisibilityObserver=new MutationObserver(()=>{
    if(!home.hidden)resetOpenTransition();
  });
  homeVisibilityObserver.observe(home,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('pageshow',()=>{if(!home.hidden)resetOpenTransition();});
  function onDown(e){if(openingCard)return;cancelAnimation();isDragging=true;dragMoved=false;carousel.classList.add('dragging');startX=e.clientX;startOffset=rawOffset;lastTime=performance.now();lastRawOffset=rawOffset;dragVelocity=0;}
  function onMove(e){
    if(!isDragging)return;if(e.cancelable)e.preventDefault();const diff=e.clientX-startX;if(Math.abs(diff)>3)dragMoved=true;
    const next=startOffset-diff/220,now=performance.now(),dt=now-lastTime;
    if(dt>0){dragVelocity=(next-lastRawOffset)/dt*16;lastRawOffset=next;lastTime=now;}
    rawOffset=next;render(next);
  }
  function onUp(e){
    if(!isDragging)return;isDragging=false;carousel.classList.remove('dragging');
    const elapsed=performance.now()-pointerDownTime,dist=Math.hypot(e.clientX-pointerDownPos.x,e.clientY-pointerDownPos.y),wasTap=!dragMoved&&dist<5&&elapsed<300;
    if(wasTap){
      const card=e.target.closest('.new-dest-card');
      if(card){const index=Number(card.dataset.index);if(card.classList.contains('center-card'))playOpenTransition(card,index);else goToCard(index);}
      else snapTo(mod(Math.round(rawOffset),TOTAL),420);
      return;
    }
    const threshold=.15;let target;
    if(Math.abs(dragVelocity)>threshold){const projected=rawOffset+dragVelocity*8;target=mod(Math.round(projected),TOTAL);const speed=Math.min(Math.abs(dragVelocity)*4,4),distance=Math.abs(shortestDelta(rawOffset,target)),duration=Math.max(200,Math.min(600,distance*320/speed));currentIndex=target;snapTo(target,duration);}
    else{target=mod(Math.round(rawOffset),TOTAL);currentIndex=target;snapTo(target,420);}
  }
  carousel.addEventListener('pointerdown',e=>{pointerDownTime=performance.now();pointerDownPos={x:e.clientX,y:e.clientY};onDown(e);});
  window.addEventListener('pointermove',onMove,{passive:false});
  window.addEventListener('pointerup',onUp);
  carousel.addEventListener('contextmenu',e=>e.preventDefault());
  document.addEventListener('keydown',e=>{if(home.hidden)return;if(e.key==='ArrowLeft')goToCard(currentIndex-1);else if(e.key==='ArrowRight')goToCard(currentIndex+1);else if(e.key==='Enter')openDestination(currentIndex);});
  render(0);
})();
