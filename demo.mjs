import {mkdtempSync,writeFileSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {compose} from './compose.mjs'
const dir=mkdtempSync('demo-')
process.chdir(dir)
console.log('Local examples in '+dir)
const generate=(src,opts)=>execFileSync('ffmpeg',['-nostdin','-v','error','-n','-f','lavfi','-i',src,...opts])
generate('color=c=navy:s=180x320',['-frames:v','1','-threads','1','start.png'])
generate('testsrc2=s=320x180:r=30:d=2',['-c:v','libx264','-threads','1','-pix_fmt','yuv420p','move.mp4'])
generate('sine=frequency=260:duration=6:sample_rate=48000',['-c:a','pcm_s16le','mix.wav'])
writeFileSync('text.srt','1\n00:00:01,000 --> 00:00:02,500\nDemo\n')
const shots=[{source:'start.png',kind:'still',startFrame:0,frameCount:60},{source:'move.mp4',kind:'video',startFrame:60,frameCount:60},{source:'start.png',kind:'still',startFrame:120,frameCount:60}]
const p={fps:30,width:180,height:320,totalFrames:180,shots,audio:'mix.wav',subtitles:'text.srt'}
function example(name,plan){
  writeFileSync(name+'.json',JSON.stringify(plan,null,2))
  const r=compose(plan,name+'.mp4')
  assert.equal(r.frames,180)
  assert.equal(r.seconds,6)
  console.log(name,r)
}
example('portrait',p)
example('landscape',{...p,width:320,height:180,subtitles:undefined})
assert.throws(()=>compose(p,'portrait.mp4'),/destination exists/)
assert.throws(()=>compose({...p,shots:[shots[0],shots[2]]},'invalid.mp4'),/gap or overlap/)
assert.throws(()=>compose({...p,shots:[shots[0],{...shots[1],startFrame:59}]},'invalid.mp4'),/gap or overlap/)
assert.throws(()=>compose({...p,totalFrames:179,shots:[...shots.slice(0,2),{...shots[2],frameCount:59}]},'invalid.mp4'),/audio length mismatch/)
assert.throws(()=>compose({...p,shots:[{...shots[1],startFrame:0,frameCount:180}]},'invalid.mp4'),/output video mismatch/)
writeFileSync('long.srt','1\n00:00:04,000 --> 00:00:06,001\nToo long\n')
assert.throws(()=>compose({...p,subtitles:'long.srt'},'invalid.mp4'),/track overrun/)
assert(!existsSync('invalid.mp4'))
console.log('6 negative cases passed. No invalid output was published.')
if(process.argv.includes('--long')){
  generate('sine=frequency=330:duration=90:sample_rate=48000',['-c:a','pcm_s16le','long.wav'])
  writeFileSync('captions.srt','1\n00:00:00,400 --> 00:00:02,200\n示例一\n\n2\n00:01:25,000 --> 00:01:29,500\n示例二\n')
  const full={...p,width:720,height:1280,totalFrames:2700,audio:'long.wav',subtitles:'captions.srt',shots:[
    {...shots[0],frameCount:1320},
    {...shots[1],startFrame:1320},
    {...shots[2],startFrame:1380,frameCount:1320}
  ]}
  writeFileSync('long.json',JSON.stringify(full,null,2))
  const result=compose(full,'long.mp4')
  assert.equal(result.frames,2700)
  assert.equal(result.seconds,90)
  const text=execFileSync('ffmpeg',['-v','error','-i','long.mp4','-map','0:s:0','-f','srt','-'],{encoding:'utf8'})
  assert(text.includes('示例一')&&text.includes('示例二'))
  console.log('90-second portrait, Chinese soft subtitles verified',result)
}
