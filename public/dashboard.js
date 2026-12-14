const $ = id => document.getElementById(id);
const sessions = ['Quiet room','Desk fan','Conversation','Music'];
const sensors = ['A0','A5'];
const colors = ['#176fa5','#b44e2b'];
const starting = [[9,11],[20,17],[16,21],[28,25]];
const jumps = [[[17],[]],[[8,20],[18]],[[6,14,24],[8,18]],[[5,10,19,25],[7,16,23]]];
const data = [];
sessions.forEach((session,s) => sensors.forEach((sensor,m) => {
  let baseline = starting[s][m];
  for(let report=1;report<=30;report++){
    const changed = jumps[s][m].includes(report);
    if(changed) baseline += report>20 ? -2 : 3;
    const pulse = report===15 ? (m===0 ? 21 : 12) : 0;
    const rms = Math.round((baseline + 2*Math.sin(report*.9+m) + pulse)*10)/10;
    data.push({session,sensor,report,baseline,rms,low:rms-2,high:rms+3,changed});
  }
}));
const tabs = [...document.querySelectorAll('[role=tab]')];
const mean = a => a.reduce((n,v)=>n+v,0)/a.length;
const format = n => n==null ? '—' : Number(n.toFixed(1)).toString();
let view='averages';
function selectView(id){
  view=id;
  $('desk').dataset.view=id;
  $('panel').setAttribute('aria-labelledby',id);
  tabs.forEach(t=>{
    t.setAttribute('aria-selected',String(t.id===id));
    t.tabIndex=t.id===id ? 0 : -1;
  });
  render();
}
function svg(tag,attrs,content){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  if(content!==undefined) el.textContent=content;
  $('plot').append(el);
  return el;
}
function label(x,y,value,anchor='middle'){
  return svg('text',{x,y,'text-anchor':anchor,'font-size':13},value);
}
function table(headers,rows){
  $('head').replaceChildren(); $('rows').replaceChildren();
  const h=$('head').insertRow();
  for(const col of headers){const th=document.createElement('th');th.scope='col';th.textContent=col;h.append(th);}
  for(const values of rows){const row=$('rows').insertRow();for(const value of values)row.insertCell().textContent=value;}
}
function render(){
  const sparse=$('source').value==='one';
  const rows=sparse ? data.slice(0,1) : data;
  const timeline=view==='timeline', changes=view==='changes';
  const names=sparse ? sessions.slice(0,1) : sessions;
  const within=rows.filter(r=>r.session===$('session').value);
  const last=Math.max(...within.map(r=>r.report));
  const cutoff=$('limit').value==='all' ? 0 : last-Number($('limit').value);
  const selected=within.filter(r=>r.report>cutoff);
  const summaries=names.map(name=>sensors.map(sensor=>{
    const group=rows.filter(r=>r.sensor===sensor && r.session===name);
    if(!group.length) return null;
    return changes ? group.filter(r=>r.changed).length : mean(group.map(r=>r.baseline));
  }));
  $('title').textContent=timeline ? 'Readings against baseline' : changes ? 'Baseline changes by session' : 'Average baseline by session';
  $('description').textContent=timeline ? 'Steps show each microphone’s baseline. Markers show measured report RMS.' : changes ? 'Each bar counts recorded baseline changes for one microphone.' : 'Each pair compares the two microphones during the same recording.';
  $('unit').textContent=changes ? 'Recorded changes' : 'Sound level · RMS ADC counts';
  $('controls').hidden=!timeline;
  $('note').textContent=sparse ? 'One simulated A0 row. A5 has no readings in this sample.' : '';
  $('plot').replaceChildren();
  const width=Math.max(280,Math.round($('plot').getBoundingClientRect().width));
  const tall=250, left=32, right=12, base=201, top=22, span=width-left-right;
  $('plot').setAttribute('viewBox','0 0 '+width+' '+tall);
  $('plot').setAttribute('aria-label',$('title').textContent+'; simulated data');
  const maximum=timeline ? Math.max(...selected.map(r=>Math.max(r.rms,r.baseline))) : Math.max(...summaries.flat().filter(v=>v!=null));
  const tick=changes ? Math.max(1,Math.ceil(maximum/4)) : Math.max(5,5*Math.ceil(maximum/20));
  const y=v=>base-(v/(4*tick))*(base-top);
  for(let i=0;i<=4;i++){
    svg('line',{x1:left,x2:width-right,y1:y(i*tick),y2:y(i*tick),stroke:'#dce2df'});
    label(left-8,y(i*tick)+4,i*tick,'end');
  }
  if(!timeline){
    const group=span/names.length, bar=Math.min(group*.30,44);
    summaries.forEach((values,i)=>{
      const center=left+(i+.5)*group;
      values.forEach((v,m)=>{
        if(v==null)return;
        const x=center+(m===0 ? -bar-1 : 1);
        svg('rect',{x,y:y(v),width:bar,height:base-y(v),fill:colors[m],rx:2});
        label(x+bar/2,y(v)-5,format(v));
      });
      const words=names[i].split(' ');
      if(width<500 && words.length>1){label(center,base+18,words[0]);label(center,base+34,words[1]);}
      else label(center,base+20,names[i]);
    });
    $('caption').textContent=changes ? 'Recorded change counts' : 'Mean baseline in RMS ADC counts';
    table(['Session',...sensors],summaries.map((v,i)=>[names[i],...v.map(format)]));
    return;
  }
  const first=selected[0].report;
  const x=n=>last===first ? left+span/2 : left+6+(span-12)*(n-first)/(last-first);
  const ticks=[...new Set([first,Math.round((first+last)/2),last])];
  ticks.forEach(n=>label(x(n),base+21,n));
  label(left+span/2,base+43,'Report number · 20 s spacing in sample');
  sensors.forEach((sensor,m)=>{
    const points=selected.filter(r=>r.sensor===sensor);
    if(!points.length)return;
    const path=points.map((r,i)=>i===0 ? 'M '+x(r.report)+' '+y(r.baseline) : 'H '+x(r.report)+' V '+y(r.baseline)).join(' ');
    svg('path',{d:path,fill:'none',stroke:colors[m],'stroke-width':2.4});
    if(points.length===1)svg('line',{x1:x(first)-9,x2:x(first)+9,y1:y(points[0].baseline),y2:y(points[0].baseline),stroke:colors[m],'stroke-width':2.4});
    for(const r of points){
      const px=x(r.report),py=y(r.rms);
      const marker=m===0 ? svg('circle',{cx:px,cy:py,r:4,fill:colors[m]}) : svg('polygon',{points:(px)+','+(py-5)+' '+(px+4.5)+','+(py+3.5)+' '+(px-4.5)+','+(py+3.5),fill:colors[m]});
      const tip=document.createElementNS('http://www.w3.org/2000/svg','title');
      tip.textContent=sensor+' · Report '+r.report+' · RMS '+format(r.rms)+' · Baseline '+r.baseline+' · Low '+format(r.low)+' · High '+format(r.high);
      marker.append(tip);
    }
  });
  $('caption').textContent='Sound readings for the visible reports · RMS ADC counts';
  table(['Mic','Lowest','Average report RMS','Highest'],sensors.map(sensor=>{
    const points=selected.filter(r=>r.sensor===sensor);
    if(!points.length)return [sensor,'—','—','—'];
    return [sensor,...[Math.min(...points.map(r=>r.low)),mean(points.map(r=>r.rms)),Math.max(...points.map(r=>r.high))].map(format)];
  }));
}
function resetSessions(){
  const names=$('source').value==='one' ? sessions.slice(0,1) : sessions;
  $('session').replaceChildren(...names.map(name=>new Option(name,name)));
}
export function initDashboard() {
  tabs.forEach((tab, index) => {
    tab.onclick = () => selectView(tab.id);
    tab.onkeydown = event => {
      const destinations = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1
      };
      if (!(event.key in destinations)) return;
      event.preventDefault();
      const nextTab = tabs[destinations[event.key]];
      nextTab.focus();
      selectView(nextTab.id);
    };
  });

  $('source').onchange = () => {
    resetSessions();
    render();
  };
  $('session').onchange = render;
  $('limit').onchange = render;
  window.addEventListener('resize', render);

  resetSessions();
  selectView('averages');
}

