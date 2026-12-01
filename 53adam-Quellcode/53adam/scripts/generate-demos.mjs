import {mkdirSync,writeFileSync} from 'node:fs'
import {deflateSync} from 'node:zlib'
const directory=new URL('../public/media/',import.meta.url)
mkdirSync(directory,{recursive:true})
const tempos=[142,154,128,147,132,94,138,108]
const roots=[42,36,39,43,45,38,46,40]
const size=600
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
const tau=Math.PI*2
const rng=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296}
function chunk(type,data){
  const payload=Buffer.concat([Buffer.from(type),data])
  let crc=-1
  for(const byte of payload){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0)}
  const head=Buffer.alloc(4),tail=Buffer.alloc(4)
  head.writeUInt32BE(data.length);tail.writeUInt32BE((~crc)>>>0)
  return Buffer.concat([head,payload,tail])
}
function cover(i){
  const noise=rng(i+33)
  const raw=Buffer.alloc((size+1)*size)
  const header=Buffer.alloc(13)
  header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8
  const glow=(x,falloff)=>Math.exp(-Math.abs(x)*falloff)
  const sat=x=>clamp(x,0,1)
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const x=(col-size/2)/size,y=(row-size/2)/size
    const radius=Math.hypot(x,y)
    const angle=Math.atan2(y,x)
    const wave=Math.sin(x*11+y*7)+.4*Math.cos(x*24-y*22)+.15*Math.sin(x*64+y*53)
    let light=8+19*(1-sat(radius*1.6))
    switch(i){
      case 0:{
        const x1=x+.07,y1=y+.02,r=Math.hypot(x1,y1)
        const crescent=glow(r-.286,90)*sat((.3+x1*2-y1*.8))
        light+=195*crescent+38*glow(r-.30,27)*sat(.55+x1*3)
        light+=13*glow(y-.29-wave*.017,21)
        break
      }
      case 1:{
        const u=(x+y*.52)*.9,v=y-x*.16
        const rect=Math.max(Math.abs(u)*1.3,Math.abs(v))
        light+=150*glow(rect-.258,110)*sat(.75-v*2-u)+45*glow(u+.14,20)*sat((.28-rect)*22)
        light+=31*glow(v+.18+u*.14,55)*sat((.4-Math.abs(u))*6)
        break
      }
      case 2:{
        const ripple=Math.sin(angle*5+radius*28)
        const glass=radius-.22-ripple*.029
        light+=170*glow(glass,62)*sat(.60+.5*Math.sin(angle*2+1))+50*glow(glass-.075,30)*sat(.65+x)
        light+=17*glow(y+x*.71+.02,9)
        break
      }
      case 3:{
        const height=.14-.29*Math.exp(-((x+.08)**2)*14)+.035*wave
        const rock=sat((y-height)*90)
        light+=rock*(29+18*wave+13*Math.cos(x*132+y*30))+70*glow(y-height,32)
        light+=14*glow(y+.28,14)*(1-rock)
        break
      }
      case 4:{
        light+=150*glow(y+x*.42-.03*Math.sin(x*24),69)*sat(1-radius*1.5)
        light+=sat(.5+x)*52*glow(y+x*.41+.14,42)+18*Math.cos(y*171+x*25)*glow(y+x*.4,18)
        break
      }
      case 5:{
        const dx=x-.09,dy=y+.09,r=Math.hypot(dx,dy)
        light+=147*sat((.18-r)*100)*sat(.67-y*2-x)+23*glow(r-.18,10)
        const ground=.23+.042*wave
        light+=40*glow(y-ground,15)+sat((y-ground)*30)*(21+8*wave)
        break
      }
      case 6:{
        const tilt=y-x*.45
        const orbit=Math.hypot(x,tilt*2.15)
        light+=151*glow(orbit-.36,64)*sat(.55-x+tilt*2)+98*glow(radius-.174,63)*sat(.57-y*2)
        light+=25*glow(orbit-.405,26)
        break
      }
      case 7:{
        for(let band=0;band<7;band++){
          const fold=x-.19+band*.062+Math.sin(y*7+band*.46)*.096
          light+=glow(fold,51)*sat(.75-y*.94)*(.9+.13*band)*29
        }
        light+=42*glow(y+.12+wave*.05,15)
        break
      }
    }
    const grain=(noise()-.5)*25+(noise()-.5)*12
    raw[row*(size+1)+col+1]=clamp(light*(1-sat(radius*.42))+grain,0,255)
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
}
function beat(i){
  const bpm=tempos[i],root=roots[i],rate=24000,count=Math.floor(rate*60/bpm*24)
  const sound=Buffer.alloc(44+count*2)
  const noise=rng(300+i)
  sound.write('RIFF');sound.writeUInt32LE(sound.length-8,4);sound.write('WAVEfmt ',8)
  sound.writeUInt32LE(16,16);sound.writeUInt16LE(1,20);sound.writeUInt16LE(1,22)
  sound.writeUInt32LE(rate,24);sound.writeUInt32LE(rate*2,28);sound.writeUInt16LE(2,32);sound.writeUInt16LE(16,34)
  sound.write('data',36);sound.writeUInt32LE(count*2,40)
  const freq=midi=>440*2**((midi-69)/12)
  const unit=60/bpm
  const chords=[[0,3,7,10],[-4,0,3,7],[-2,2,5,8],[-5,0,2,7]]
  const leadPattern=[0,2,1,3,1,2,3,2]
  let last=0
  for(let n=0;n<count;n++){
    const t=n/rate,bar=Math.floor(t/(unit*4)),pulse=(t/unit)%4
    const chord=chords[(bar+i)%4]
    const kickBeats=i%3===0?[0,1.5,2.75,3.5]:i%3===1?[0,.75,2.5,3.25]:[0,1.75,2.5]
    const kickPosition=kickBeats.filter(position=>position<=pulse).at(-1)??0
    const kickTime=(pulse-kickPosition)*unit
    const kick=Math.sin(tau*(42*kickTime+51*(1-Math.exp(-kickTime*35))/35))*Math.exp(-kickTime*19)*.40
    const bassFreq=freq(root-12+chord[0])
    const bass=(Math.sin(tau*bassFreq*kickTime)+.18*Math.sin(tau*bassFreq*kickTime*2))*Math.min(1,kickTime*130)*Math.exp(-kickTime*3.1)*.19
    const snareTime=pulse>=3?(pulse-3)*unit:pulse>=1?(pulse-1)*unit:1
    const snare=(noise()*2-1)*Math.exp(-snareTime*30)*.22+Math.sin(tau*166*snareTime)*Math.exp(-snareTime*55)*.11
    const hatTime=(t/(unit/2)%1)*(unit/2)
    const white=noise()*2-1
    const hat=(white-last)*Math.exp(-hatTime*(pulse%1<.5?54:95))*.086
    last=white
    const step=Math.floor(pulse*2)
    const leadTime=(pulse*2%1)*unit/2
    const leadFreq=freq(root+24+chord[leadPattern[(step+i)%8]])
    const lead=(Math.sin(tau*leadFreq*leadTime)+.28*Math.sin(tau*leadFreq*leadTime*2.003))*Math.min(1,leadTime*145)*Math.exp(-leadTime*8)*.079
    const pad=chord.reduce((sum,note)=>sum+Math.sin(tau*freq(root+12+note)*t)*.026,0)*Math.min(1,(pulse+.04)*5,(4-pulse)*4)
    const gain=Math.min(1,t*120,(count-n)/rate*10)
    sound.writeInt16LE(Math.round(clamp((kick+bass+snare+hat+lead+pad)*gain,-1,1)*32760),44+n*2)
  }
  return sound
}
for(let i=0;i<tempos.length;i++){
  writeFileSync(new URL('demo-'+(i+1)+'.png',directory),cover(i))
  writeFileSync(new URL('demo-'+(i+1)+'.wav',directory),beat(i))
}
