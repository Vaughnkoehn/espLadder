// Artifact-only trial: injects a floating accent-color picker into dist/ladder-artifact.html -> dist/ladder-trial.html
// Does not touch editor sources. Run after build_artifact.mjs.
import fs from 'node:fs';
const src = fs.readFileSync('dist/ladder-artifact.html', 'utf8');
const snip = `
<style>
#accTrial{position:fixed;right:12px;bottom:12px;z-index:200;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:8px 10px;box-shadow:0 4px 18px rgba(0,0,0,.25);font:12px system-ui,sans-serif;max-width:260px}
#accTrial b{display:block;margin-bottom:6px}
#accTrial .sw{display:flex;flex-wrap:wrap;gap:6px}
#accTrial button{display:flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink);cursor:pointer;font:12px system-ui,sans-serif}
#accTrial button i{width:12px;height:12px;border-radius:50%;display:inline-block}
#accTrial button.on{outline:2px solid var(--ink)}
</style>
<div id="accTrial"><b>Accent color trial</b><div class="sw"></div></div>
<script>
(function(){
const P=[['Original blue','#1f6feb','#5aa2ff'],['Teal','#0f8b8d','#2fd0c8'],['Cyan','#0891b2','#22d3ee'],['Indigo','#4f46e5','#8b93ff'],['Violet','#7c3aed','#b794f6'],['Magenta','#c026d3','#e879f9'],['Slate','#475569','#94a3b8'],['Gold','#a16207','#facc15']];
const root=document.documentElement,box=document.querySelector('#accTrial .sw');let cur=0;
const dark=()=>root.dataset.theme?root.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
const rgba=(h,a)=>{const n=parseInt(h.slice(1),16);return 'rgba('+(n>>16)+','+((n>>8)&255)+','+(n&255)+','+a+')'};
function apply(){const p=P[cur],c=dark()?p[2]:p[1];if(cur===0){root.style.removeProperty('--accent');root.style.removeProperty('--sel');}else{root.style.setProperty('--accent',c);root.style.setProperty('--sel',rgba(c,dark()?.2:.16));}
 [...box.children].forEach((b,i)=>b.classList.toggle('on',i===cur));}
P.forEach((p,i)=>{const b=document.createElement('button');b.innerHTML='<i style="background:'+p[1]+'"></i>'+p[0];b.onclick=()=>{cur=i;apply();};box.appendChild(b);});
new MutationObserver(apply).observe(root,{attributes:true,attributeFilter:['data-theme']});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',apply);apply();
})();
</script>
`;
fs.writeFileSync('dist/ladder-trial.html', src + snip);
console.log('dist/ladder-trial.html');
