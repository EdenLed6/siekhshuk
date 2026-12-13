import {classifyProduct,departments} from './departments.mjs';
import {departmentArt} from './department-art.mjs';
import {ui} from './locale.mjs';

const label=d=>ui(d.he,d.en);
const tileArt=new Map(departments.map(d=>[d.id,departmentArt(d.id)]));
let source,groups,selected;
export function renderDepartments(list,id,sub){
  const tiles=document.querySelector('#departments');
  const bar=document.querySelector('#subdepartments');
  const back=document.querySelector('#all-departments');
  const updated=source!==list;
  if(updated){
    source=list;
    groups=new Map(departments.map(d=>[d.id,{...d,all:[],bySub:new Map()}]));
    for(const product of list){
      const placement=classifyProduct(product),g=groups.get(placement.id);
      g.all.push(product);
      if(!g.bySub.has(placement.sub))g.bySub.set(placement.sub,[]);
      g.bySub.get(placement.sub).push(product);
    }
  }
  const active=groups.get(id);
  if(updated||selected!==id){
    selected=id;
    tiles.classList.toggle('rail',!!active);
    back.hidden=!active;
    tiles.innerHTML=[...groups.values()].filter(g=>g.all.length).map(g=>
      '<button class="department-tile" type="button" data-action="department" data-dept="'+g.id+
      '" aria-pressed="'+(g===active)+'"><span>'+tileArt.get(g.id)+'</span>'+label(g)+'</button>').join('');
  }
  bar.hidden=!active;
  if(!active)return {list,title:''};
  const options=[{id:'',he:'הכול',en:'All'},...active.subs.filter(x=>active.bySub.has(x.id))];
  const markup=options.map(o=>'<button class="chip" type="button" data-action="subdepartment" data-sub="'+o.id+
    '" aria-pressed="'+(sub===o.id)+'">'+label(o)+'</button>').join('');
  if(bar.innerHTML!==markup)bar.innerHTML=markup;
  return {list:active.bySub.get(sub)||active.all,title:label(active)};
}
