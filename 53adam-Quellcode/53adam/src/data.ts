import {createClient} from '@supabase/supabase-js'
export const supabase = import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
  : null

export interface Beat {
  id:string; title:string; bpm:number; musical_key:string; genre:string; subgenre:string
  extra_genres:string[]; tags:string[]; description:string; release_date:string; duration:number
  cover_path:string|null; audio_path:string|null; audio_name:string|null
  position:number; published:boolean; created_at:string
}
export const genres = ['Trap','Rage','Plug','PluggnB','New Jazz','Drill','UK Drill','Detroit','Boom Bap','Cloud Rap','R&B','Ambient','EDM','House','Techno','Hyperpop','Phonk','Afrobeat','Amapiano','Reggaeton','Lo-Fi','Hip-Hop','Jersey Club','Soul','UK Garage','DnB','Experimental']
export const keys = ['C','B#','C#','Db','D','D#','Eb','E','Fb','E#','F','F#','Gb','G','G#','Ab','A','A#','Bb','B','Cb'].flatMap(note=>['Major','Minor'].map(mode=>note+' '+mode))
export const unique = (values:string[]) => [...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b))
export const duration = (value:number) => Number.isFinite(value) ? Math.floor(value/60)+':'+String(Math.floor(value%60)).padStart(2,'0') : '0:00'
export const blank = (title=''):Beat => ({id:crypto.randomUUID(),title,bpm:140,musical_key:'C Minor',genre:'Trap',subgenre:'',extra_genres:[],tags:[],description:'',release_date:new Date().toISOString().slice(0,10),duration:0,cover_path:null,audio_path:null,audio_name:null,position:0,published:false,created_at:new Date().toISOString()})
const samples = [
  ['After Hours',142,'F# Minor','Trap','Dark Trap'],
  ['Cold Signal',154,'C Minor','Rage','Melodic Rage'],
  ['Glass Room',128,'Eb Minor','New Jazz','Experimental'],
  ['No Receiver',147,'G Minor','Drill','UK Drill'],
  ['Night Static',132,'A Minor','Cloud Rap','Ambient Trap'],
  ['Soft Focus',94,'D Minor','Lo-Fi','Dusty Lo-Fi'],
  ['Low Orbit',138,'Bb Minor','PluggnB','Melodic Plug'],
  ['Faint Memory',108,'E Minor','R&B','Alt R&B'],
] as const
export const demos:Beat[] = samples.map(([title,bpm,musical_key,genre,subgenre],i)=>{
  const id='demo-'+(i+1)
  return {...blank(title),id,bpm,musical_key,genre,subgenre,position:i,published:true,release_date:'2026-11-'+(28-i),duration:60/bpm*24,cover_path:'/media/'+id+'.png',audio_path:'/media/'+id+'.wav',audio_name:title+'.wav'}
})
declare global { interface Window { archivePreviewMedia?: Record<string,string> } }
const previewUrls = new Map<string,string>()
export function isDemo(beat:Beat){return beat.id.startsWith('demo-')}
export async function media(beat:Beat,bucket:'covers'|'audio',download=false) {
  const path = bucket==='covers' ? beat.cover_path : beat.audio_path
  if(!path) throw new Error('Datei fehlt.')
  if(isDemo(beat)) {
    const embedded=window.archivePreviewMedia?.[path]
    if(!embedded)return path
    const cached=previewUrls.get(path)
    if(cached)return cached
    const binary=atob(embedded)
    const bytes=Uint8Array.from(binary,character=>character.charCodeAt(0))
    const url=URL.createObjectURL(new Blob([bytes],{type:bucket==='covers'?'image/png':'audio/wav'}))
    previewUrls.set(path,url)
    return url
  }
  if(!supabase) throw new Error('Supabase ist noch nicht verbunden.')
  const {data,error} = await supabase.storage.from(bucket).createSignedUrl(path,3600,download?{download:beat.audio_name||true}:undefined)
  if(error) throw error
  return data.signedUrl
}
export function audioDownload(url:string, filename:string) {
  const link=document.createElement('a')
  link.href=url
  link.download=filename
  document.body.append(link)
  link.click()
  link.remove()
}
export function message(error:unknown) {
  if(typeof error==='object' && error && 'message' in error) return String(error.message)
  return String(error)
}
