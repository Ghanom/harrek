import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const g=f=>{const i=process.argv.indexOf(f);return i>=0?process.argv[i+1]:null;};
const scene=g('--scene'),jobId=g('--jobId'),dur=Number(g('--duration')||5),fps=Number(g('--fps')||30),w=Number(g('--width')||1080),h=Number(g('--height')||1920);
if(!scene||!jobId){console.error('missing');process.exit(1);}
const src=fs.existsSync(ROOT+'/mcp-scenes/'+scene+'.html')?ROOT+'/mcp-scenes/'+scene+'.html':ROOT+'/library/hf/'+scene+'.html';
if(!fs.existsSync(src)){console.error('not found',src);process.exit(1);}
const dir=ROOT+'/work/mcp-hf/'+jobId+'/scene';
fs.rmSync(ROOT+'/work/mcp-hf/'+jobId,{recursive:true,force:true});
fs.mkdirSync(dir+'/fonts',{recursive:true});
let html=fs.readFileSync(src,'utf8');
const sj=JSON.stringify({width:w,height:h,badge:'harrek-mcp',headline:'Hello from HyperFrames',subtext:'Rendered via MCP',style:'default'}).replace(/</g,'\\u003c');
html=html.replace(/%%TITLE%%/g,'harrek-mcp').replace(/%%WIDTH%%/g,String(w)).replace(/%%HEIGHT%%/g,String(h)).replace(/%%DURATION%%/g,String(dur)).replace(/%%INDEX%%/g,'0').replace(/%%TOTAL%%/g,'1').replace(/%%BG%%/g,'#0b1020').replace(/%%PRIMARY%%/g,'#7c5cff').replace(/%%SECONDARY%%/g,'#ff5c8a').replace(/%%ACCENT%%/g,'#4dd4ff').replace(/%%SCENE_JSON%%/g,sj);
fs.writeFileSync(dir+'/index.html',html);
const gsap=ROOT+'/node_modules/gsap/dist/gsap.min.js';
if(fs.existsSync(gsap))fs.copyFileSync(gsap,dir+'/gsap.min.js');
for(const f of ['Tajawal-Black.ttf','Tajawal-Bold.ttf','Tajawal-Regular.ttf']){const p=ROOT+'/assets/fonts/'+f;if(fs.existsSync(p))fs.copyFileSync(p,dir+'/fonts/'+f);}
const cairo=ROOT+'/assets/fonts/Cairo[slnt,wght].ttf';if(fs.existsSync(cairo))fs.copyFileSync(cairo,dir+'/fonts/Cairo.ttf');
const hf=ROOT+'/node_modules/.bin/hyperframes';
const env={...process.env,HYPERFRAMES_NO_ORPHAN_CLEANUP:'1',HYPERFRAMES_FFMPEG_PATH:process.env.FFMPEG_PATH||'/usr/bin/ffmpeg',HYPERFRAMES_FFPROBE_PATH:process.env.FFPROBE_PATH||'/usr/bin/ffprobe'};
const r=spawnSync(hf,['render','-o','clip.mp4','--fps',String(fps),'--crf','20','--workers','2','--quiet'],{cwd:dir,env,stdio:'inherit',timeout:420000});
if(r.status!==0||!fs.existsSync(dir+'/clip.mp4')){console.error('render failed');process.exit(1);}
const out=ROOT+'/data/jobs/'+jobId;fs.mkdirSync(out,{recursive:true});fs.copyFileSync(dir+'/clip.mp4',out+'/final.mp4');console.log('rendered',out+'/final.mp4');
const up=spawnSync('node',[ROOT+'/scripts/publish-release-asset.mjs','job-'+jobId,out+'/final.mp4','final.mp4'],{cwd:ROOT,env:process.env,stdio:'inherit'});
if(up.status!==0)process.exit(1);
