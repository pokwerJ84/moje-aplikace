const fs=require('fs'),vm=require('vm'),assert=require('assert');
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.styles={};this.style={setProperty:(k,v)=>this.styles[k]=v,removeProperty:k=>delete this.styles[k]};this.className='';this.attributes={};this.textContent='';this.classList={add:v=>this.className+=' '+v,remove(){},toggle(){},contains:v=>this.className.split(' ').includes(v)};this.height=0;}
 append(...nodes){this.children.push(...nodes.filter(Boolean))}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 before(){}
 remove(){}
 setAttribute(k,v){this.attributes[k]=String(v)}
 getAttribute(k){return this.attributes[k]??null}
 removeAttribute(k){delete this.attributes[k]}
 addEventListener(k,v){this['on'+k]=v}
 querySelector(){return null}
 querySelectorAll(){return []}
 get childElementCount(){return this.children.length}
 getBoundingClientRect(){return {height:this.height,bottom:this.height}}
}
const nodes=new Map(['#main','#import','#pdfimport','#theme','#settings-top','body > header'].map(id=>[id,new Element('div')]));
const headerNode=nodes.get('body > header');headerNode.height=112;
function lookup(n,id){if(n.id===id)return n;for(const c of n.children||[]){let found=lookup(c,id);if(found)return found}return null}
const document={querySelector:q=>nodes.get(q)||lookup(nodes.get('#main'),q.slice(1))||null,querySelectorAll:q=>[],createElement:t=>new Element(t),createTextNode:t=>String(t),documentElement:new Element('html'),body:new Element('body'),addEventListener(){}};
let resize;
const context={document,localStorage:{getItem:()=>null,setItem(){}},navigator:{serviceWorker:null},window:{scrollTo(){},addEventListener(){}},ResizeObserver:class{constructor(fn){resize=fn}observe(){}},console,assert,setTimeout,clearTimeout,URL,Blob,TextDecoder,requestAnimationFrame:()=>{},indexedDB:{}};
vm.createContext(context);
const app=fs.readFileSync('nihongo-benkyo/app.js','utf8');
const start=app.indexOf('// Show the device');
vm.runInContext(app.slice(0,start)+`
lessons=[{id:1,title:"Test lesson",words:[],sentences:[],pdfPath:"./PDF/Japanese_Lesson_01_Color_Cards.pdf"}];currentLesson=1;
view="notes";render();
const barNode=main.children.find(n=>n.className==="study-material-back-bar");
assert(barNode);assert.equal(barNode.children[0].textContent,"← Back");
assert.equal(document.documentElement.styles["--nb-header-height"],"112px");
assert.equal(main.children[main.children.indexOf(barNode)+1].textContent,"Open original PDF");
})();`,context);
headerNode.height=136;resize();assert.equal(document.documentElement.styles['--nb-header-height'],'136px');
const css=fs.readFileSync('nihongo-benkyo/style.css','utf8');
assert(css.includes('position:sticky;top:var(--nb-header-height,64px);z-index:2'));
assert(css.includes('padding:8px 0 12px'));
console.log('PASS: Back bar, real header height, resizes when header changes, and PDF gap retained.');
