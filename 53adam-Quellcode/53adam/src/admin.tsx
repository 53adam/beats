import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Upload,Plus,Trash2,ArrowUp,ArrowDown,LogOut,Scissors,FileAudio,X} from 'lucide-react'
import {Upload as TusUpload} from 'tus-js-client'
import {supabase,blank,genres,keys,unique,media,message,duration,type Beat} from './data'
import type {Session} from '@supabase/supabase-js'

type Draft={beat:Beat;cover?:File;audio?:File;version:number}
type Taxonomy={kind:'genre'|'subgenre';name:string}
const imageTypes:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}
const audioTypes:Record<string,string>={mp3:'audio/mpeg',wav:'audio/wav'}
const extension=(name:string)=>name.toLowerCase().split('.').pop()||''
const isAudio=(file:File)=>Object.hasOwn(audioTypes,extension(file.name))
function normalized(file:File,types:Record<string,string>,max:number){
  const type=types[extension(file.name)]
  if(!type||file.size===0)throw new Error('Ungültiger Dateityp oder leere Datei.')
  if(file.size>max)throw new Error('Datei ist zu groß. Maximum '+(max/1e6)+' MB.')
  return new File([file],file.name,{type})
}

function getDuration(file:File){
  return new Promise<number>((resolve,reject)=>{
    const player=new Audio()
    const url=URL.createObjectURL(file)
    const finish=(error?:Error)=>{
      const seconds=player.duration
      clearTimeout(timeout)
      player.removeAttribute('src')
      player.load()
      URL.revokeObjectURL(url)
      if(error||!Number.isFinite(seconds)||seconds<=0)reject(error||new Error('Audiodauer konnte nicht erkannt werden.'))
      else resolve(seconds)
    }
    const timeout=setTimeout(()=>finish(new Error('Audiodatei konnte nicht gelesen werden.')),15000)
    player.preload='metadata'
    player.onloadedmetadata=()=>finish()
    player.onerror=()=>finish(new Error('Audiodatei konnte nicht gelesen werden.'))
    player.src=url
  })
}

async function upload(bucket:'covers'|'audio',path:string,file:File,onProgress:(value:number)=>void){
  if(!supabase)throw new Error('Supabase fehlt.')
  const {data:{session}}=await supabase.auth.getSession()
  if(!session)throw new Error('Sitzung abgelaufen. Bitte erneut anmelden.')
  const url = new URL(import.meta.env.VITE_SUPABASE_URL)
  if(/^[a-z0-9]+\.supabase\.co$/.test(url.hostname))url.hostname=url.hostname.replace('.supabase.co','.storage.supabase.co')
  await new Promise<void>((resolve,reject)=>{
    new TusUpload(file,{
      endpoint:new URL('/storage/v1/upload/resumable',url).href,
      headers:{authorization:'Bearer '+session.access_token,apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY},
      uploadDataDuringCreation:true,
      storeFingerprintForResuming:false,
      chunkSize:6*1024*1024,
      retryDelays:[0,1000,3000,5000],
      metadata:{bucketName:bucket,objectName:path,contentType:file.type,cacheControl:'3600'},
      onError:reject,onSuccess:()=>resolve(),onProgress:(sent,total)=>onProgress(Math.round(sent/total*100)),
    }).start()
  })
}

function usePreview(file:File|undefined,beat:Beat,bucket:'covers'|'audio'){
  const [url,setUrl]=useState('')
  const path=bucket==='covers'?beat.cover_path:beat.audio_path
  useEffect(()=>{
    let live=true
    setUrl('')
    if(file){const local=URL.createObjectURL(file);setUrl(local);return()=>URL.revokeObjectURL(local)}
    if(path)void media(beat,bucket).then(value=>{if(live)setUrl(value)}).catch(()=>{})
    return()=>{live=false}
  },[file,path,beat.id,bucket])
  return url
}

function Crop({url,onApply,onClose}:{url:string;onApply:(file:File)=>void;onClose:()=>void}){
  const [zoom,setZoom]=useState(1)
  const [x,setX]=useState(50)
  const [y,setY]=useState(50)
  const [failure,setFailure]=useState('')
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const source=new Image()
    let live=true
    source.crossOrigin='anonymous'
    source.onload=()=>{
      if(!live)return
      const surface=canvas.current
      const context=surface?.getContext('2d')
      if(!surface||!context)return
      const side=Math.min(source.naturalWidth,source.naturalHeight)/zoom
      context.drawImage(source,(source.naturalWidth-side)*x/100,(source.naturalHeight-side)*y/100,side,side,0,0,surface.width,surface.height)
    }
    source.onerror=()=>{if(live)setFailure('Das Cover konnte nicht geladen werden.')}
    source.src=url
    return()=>{live=false}
  },[url,zoom,x,y])
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{dialog.current?.showModal()},[])
  return <dialog ref={dialog} className="crop glass" onCancel={event=>{event.preventDefault();onClose()}}><div className="crop-inner">
    <div className="section-title"><h3>Cover zuschneiden</h3><button className="icon-btn" onClick={onClose} aria-label="Schließen"><X size={20}/></button></div>
    <canvas ref={canvas} width="1000" height="1000" aria-label="Quadratische Cover-Vorschau"/>
    <label>Zoom<input type="range" min="1" max="4" step=".01" value={zoom} onChange={event=>setZoom(+event.target.value)}/></label>
    <label>Horizontal<input type="range" min="0" max="100" value={x} onChange={event=>setX(+event.target.value)}/></label>
    <label>Vertikal<input type="range" min="0" max="100" value={y} onChange={event=>setY(+event.target.value)}/></label>
    {failure&&<p role="alert">{failure}</p>}
    <button className="button primary" disabled={Boolean(failure)} onClick={()=>canvas.current?.toBlob(blob=>{if(blob)onApply(new File([blob],'cover.webp',{type:'image/webp'}));else setFailure('Cover konnte nicht gespeichert werden.')},'image/webp',.94)}>Zuschnitt übernehmen</button>
  </div></dialog>
}

export function Admin({onChange}:{onChange:()=>Promise<void>}){
  const [session,setSession]=useState<Session|null>(null)
  const [access,setAccess]=useState<boolean|null>(null)
  const [authReady,setAuthReady]=useState(false)
  const [rows,setRows]=useState<Beat[]>([])
  const [taxonomy,setTaxonomy]=useState<Taxonomy[]>([])
  const [drafts,setDrafts]=useState<Draft[]>([])
  const [selected,setSelected]=useState('')
  const [progress,setProgress]=useState('')
  const [feedback,setFeedback]=useState('')
  const [busy,setBusy]=useState(false)
  const [crop,setCrop]=useState(false)
  const [drag,setDrag]=useState(false)
  const [kind,setKind]=useState<Taxonomy['kind']>('genre')
  const [taxName,setTaxName]=useState('')
  const current=drafts.find(item=>item.beat.id===selected)
  const fallback=useRef<Beat>(blank()).current
  const beat=current?.beat||fallback
  const coverUrl=usePreview(current?.cover,beat,'covers')
  const audioUrl=usePreview(current?.audio,beat,'audio')
  const userId=session?.user.id

  useEffect(()=>{
    if(!supabase)return
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{setSession(next);setAuthReady(true)})
    return()=>subscription.unsubscribe()
  },[])
  useEffect(()=>{
    let live=true
    setAccess(null)
    setRows([])
    setTaxonomy([])
    setDrafts([])
    setSelected('')
    if(userId&&supabase)void supabase.from('archive_admin').select('user_id').eq('user_id',userId).maybeSingle().then(({data,error})=>{
      if(live){setAccess(Boolean(data));if(error)setFeedback(message(error))}
    })
    return()=>{live=false}
  },[userId])
  async function reload(){
    if(!supabase)return
    const all:Beat[]=[]
    for(let start=0;;start+=500){
      const {data,error}=await supabase.from('beats').select('*').order('position').order('id').range(start,start+499)
      if(error)throw error
      all.push(...data)
      if(data.length<500)break
    }
    const {data,error}=await supabase.from('taxonomy').select('*').order('name')
    if(error)throw error
    setRows(all)
    setTaxonomy(data)
  }
  useEffect(()=>{if(access)void reload().catch(error=>setFeedback(message(error)))},[access])

  function update(patch:Partial<Beat>,assets?:Partial<Pick<Draft,'audio'|'cover'>>,id=selected){
    setDrafts(items=>items.map(item=>item.beat.id===id?{...item,...assets,beat:{...item.beat,...patch}}:item))
  }
  function edit(row:Beat){
    if(!drafts.some(item=>item.beat.id===row.id))setDrafts(items=>[...items,{beat:row,version:0}])
    setSelected(row.id)
    setFeedback('')
  }
  function nextPosition(){return Math.max(-1,...rows.map(row=>row.position),...drafts.map(item=>item.beat.position))+1}
  function addBlank(){edit({...blank(),position:nextPosition()})}
  async function addFiles(files:FileList|File[]){
    if(busy)return
    const source=Array.from(files)
    const audio=source.filter(isAudio)
    if(!audio.length){setFeedback('Bitte MP3- oder WAV-Dateien hinzufügen.');return}
    const position=nextPosition()
    setBusy(true)
    try{
      const results=await Promise.allSettled(audio.map(async (file,index)=>{
        const validated=normalized(file,audioTypes,50000000)
        const title=file.name.replace(/\.[^.]+$/,'')
        const matching=source.find(image=>Object.hasOwn(imageTypes,extension(image.name))&&image.name.replace(/\.[^.]+$/,'').toLowerCase()===title.toLowerCase())
        return {beat:{...blank(title.slice(0,120)),duration:await getDuration(validated),position:position+index},audio:validated,cover:matching?normalized(matching,imageTypes,10000000):undefined,version:0}
      }))
      const added:Draft[]=results.flatMap(result=>result.status==='fulfilled'?[result.value]:[])
      setDrafts(items=>[...items,...added])
      if(added.length)setSelected(added[0].beat.id)
      setFeedback(results.flatMap(result=>result.status==='rejected'?[message(result.reason)]:[]).join(' '))
    }finally{setBusy(false)}
  }
  async function setFile(file:File|undefined,bucket:'covers'|'audio'){
    if(!file)return
    setBusy(true)
    setFeedback('')
    try{
      if(bucket==='audio'){
        const valid=normalized(file,audioTypes,50000000)
        update({duration:await getDuration(valid)},{audio:valid})
      }else update({}, {cover:normalized(file,imageTypes,10000000)})
    }catch(error){setFeedback(message(error))}
    finally{setBusy(false)}
  }
  async function removeFile(bucket:'covers'|'audio',path:string|null){
    if(!path||!supabase)return
    const {error}=await supabase.storage.from(bucket).remove([path])
    if(error)throw error
  }
  async function persist(item:Draft,published:boolean){
    if(!supabase)throw new Error('Supabase fehlt.')
    const {beat,cover,audio}=item
    if(!beat.title.trim())throw new Error('Ein Titel ist erforderlich.')
    if(!Number.isInteger(beat.bpm)||beat.bpm<1||beat.bpm>400)throw new Error('BPM muss eine Ganzzahl von 1 bis 400 sein.')
    if(!beat.release_date||!beat.genre||!beat.musical_key||!Number.isInteger(beat.position))throw new Error('Bitte Genre, Key, Datum und Position angeben.')
    if(published&&(!(cover||beat.cover_path)||!(audio||beat.audio_path)||beat.duration<=0))throw new Error('Zum Veröffentlichen fehlen Cover oder Audiodatei.')
    const newPaths:{bucket:'covers'|'audio';path:string}[]=[]
    let updated={...beat,title:beat.title.trim(),published}
    try{
      if(cover){
        const path=beat.id+'/'+crypto.randomUUID()+'.'+extension(cover.name)
        newPaths.push({bucket:'covers',path})
        await upload('covers',path,cover,percent=>setProgress(beat.title+' · Cover '+percent+' %'))
        updated={...updated,cover_path:path}
      }
      if(audio){
        const path=beat.id+'/'+crypto.randomUUID()+'.'+extension(audio.name)
        newPaths.push({bucket:'audio',path})
        await upload('audio',path,audio,percent=>setProgress(beat.title+' · Audio '+percent+' %'))
        updated={...updated,audio_path:path,audio_name:audio.name}
      }
      const {error}=await supabase.from('beats').upsert(updated)
      if(error)throw error
    }catch(error){
      const {data:committed,error:lookupError}=await supabase.from('beats').select('cover_path,audio_path').eq('id',beat.id).maybeSingle()
      if(!lookupError)await Promise.allSettled(newPaths.filter(({bucket,path})=>path!==(bucket==='covers'?committed?.cover_path:committed?.audio_path)).map(({bucket,path})=>removeFile(bucket,path)))
      throw error
    }
    setDrafts(items=>items.map(draft=>draft.beat.id===beat.id?{beat:updated,version:draft.version+1}:draft))
    const cleanup=await Promise.allSettled([
      cover&&removeFile('covers',beat.cover_path),
      audio&&removeFile('audio',beat.audio_path),
    ])
    if(cleanup.some(result=>result.status==='rejected'))throw new Error('Beat gespeichert. Mindestens eine alte Datei konnte nicht entfernt werden.')
  }
  async function perform(action:()=>Promise<void>,success:string){
    setBusy(true)
    setFeedback('')
    try{await action();if(success)setFeedback(success)}
    catch(error){setFeedback(message(error))}
    finally{setProgress('');setBusy(false)}
  }
  async function save(items:Draft[],published:boolean){
    await perform(async()=>{
      const errors:string[]=[]
      for(const item of items){
        try{await persist(item,published)}catch(error){errors.push((item.beat.title||'Ohne Titel')+' · '+message(error))}
      }
      await reload()
      await onChange()
      if(errors.length)throw new Error(errors.join('\n'))
    },published?'Beat veröffentlicht.':'Entwurf gespeichert.')
  }
  async function remove(row:Beat){
    if(!supabase||!confirm('„'+row.title+'“ dauerhaft löschen?'))return
    const client=supabase
    await perform(async()=>{
      const {error}=await client.from('beats').delete().eq('id',row.id)
      if(error)throw error
      setDrafts(items=>items.filter(item=>item.beat.id!==row.id))
      if(selected===row.id)setSelected('')
      const cleanup=await Promise.allSettled([removeFile('covers',row.cover_path),removeFile('audio',row.audio_path)])
      await reload()
      await onChange()
      if(cleanup.some(result=>result.status==='rejected'))throw new Error('Beat gelöscht. Mindestens eine Datei konnte nicht entfernt werden.')
    },'Beat gelöscht.')
  }
  async function move(row:Beat,delta:number){
    const target=rows.findIndex(candidate=>candidate.id===row.id)+delta
    if(target<0||target>=rows.length||!supabase)return
    const client=supabase
    await perform(async()=>{
      const {data,error}=await client.rpc('move_beat',{beat_id:row.id,delta})
      if(error)throw error
      const positions=new Map((data as {id:string;position:number}[]).map(item=>[item.id,item.position]))
      setDrafts(items=>items.map(item=>positions.has(item.beat.id)?{...item,beat:{...item.beat,position:positions.get(item.beat.id)!}}:item))
      await reload()
      await onChange()
    },'Reihenfolge gespeichert.')
  }
  async function signIn(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase)return
    const provider=supabase
    const form=new FormData(event.currentTarget)
    await perform(async()=>{
      const {error}=await provider.auth.signInWithPassword({email:String(form.get('email')),password:String(form.get('password'))})
      if(error)throw error
    },'')
  }
  async function createTaxonomy(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!taxName.trim())return
    const client=supabase
    await perform(async()=>{
      const name=taxName.trim()
      const {error}=await client.from('taxonomy').insert({kind,name})
      if(error)throw error
      setTaxName('')
      if(current)update(kind==='genre'?{genre:name}:{subgenre:name})
      await reload()
    },'Auswahl hinzugefügt.')
  }
  const genreOptions=unique([...genres,...taxonomy.filter(item=>item.kind==='genre').map(item=>item.name),...rows.flatMap(row=>[row.genre,...row.extra_genres]),beat.genre,...beat.extra_genres])
  const subOptions=unique([...genres,...taxonomy.filter(item=>item.kind==='subgenre').map(item=>item.name),...rows.map(row=>row.subgenre),beat.subgenre])

  return <main className="admin archive">
    <div className="archive-heading"><div><p className="eyebrow">53ADAM</p><h1>ADMIN</h1></div>{session&&<button className="button" disabled={busy} onClick={()=>void perform(async()=>{const result=await supabase?.auth.signOut();if(result?.error)throw result.error},'')}><LogOut size={16}/> Abmelden</button>}</div>
    {!supabase&&<section className="glass panel"><h2>Supabase verbinden</h2><p>Der Adminbereich ist verfügbar, sobald das neue Supabase-Projekt eingerichtet ist.</p></section>}
    {supabase&&(!authReady||(session&&access===null))&&<p className="empty">Zugriff wird geprüft …</p>}
    {supabase&&authReady&&!session&&<form className="glass panel login" onSubmit={signIn}><h2>Anmelden</h2><label>E-Mail<input type="email" name="email" autoComplete="username" required/></label><label>Passwort<input type="password" name="password" autoComplete="current-password" required/></label><button className="button primary" disabled={busy}>Anmelden</button></form>}
    {session&&access===false&&<section className="glass panel"><h2>Kein Zugriff</h2><p>Dieser Bereich ist für den 53adam-Administrator freigegeben.</p></section>}
    {access&&<>
      <section className="glass panel"><div className="section-title"><h2>Beats hochladen</h2><button className="button" disabled={busy} onClick={addBlank}><Plus size={16}/> Neuer Beat</button></div>
        <label className={'drop '+(drag?'drag':'')} onDragOver={event=>{event.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={event=>{event.preventDefault();setDrag(false);void addFiles(event.dataTransfer.files)}}><Upload size={23}/><b>Audiodateien ablegen oder auswählen</b><small>MP3 / WAV · bis 50 MB je Datei · Cover mit gleichem Dateinamen werden zugeordnet</small><input type="file" multiple accept=".mp3,.wav,.jpg,.jpeg,.png,.webp" disabled={busy} onChange={event=>{if(event.target.files)void addFiles(event.target.files);event.target.value=''}}/></label>
        {drafts.length>0&&<div className="draft-tabs">{drafts.map(item=><div className={selected===item.beat.id?'selected':''} key={item.beat.id}><button className="button" disabled={busy} onClick={()=>setSelected(item.beat.id)}>{item.beat.title||'Ohne Titel'}</button><button className="icon-btn" title="Editor schließen" aria-label={(item.beat.title||'Entwurf')+' schließen'} disabled={busy} onClick={()=>{setDrafts(items=>items.filter(other=>other.beat.id!==item.beat.id));if(selected===item.beat.id)setSelected('')}}><X size={14}/></button></div>)}{drafts.filter(item=>!item.beat.published).length>1&&<button className="button" disabled={busy} onClick={()=>void save(drafts.filter(item=>!item.beat.published),false)}>Alle Entwürfe speichern</button>}</div>}
      </section>
      {current&&<section className="glass panel editor" key={beat.id}>
        <div className="section-title"><h2>{beat.title||'Neuer Beat'}</h2><span className="genre">{beat.published?'Veröffentlicht':'Entwurf'}</span></div>
        <fieldset disabled={busy}>
          <div className="edit-media"><div>{coverUrl?<img src={coverUrl} alt="Cover-Vorschau"/>:<div className="asset-placeholder">Cover</div>}<div className="edit-asset-actions"><label className="button file-control">{coverUrl?'Cover ersetzen':'Cover auswählen'}<input key={'cover'+current.version} type="file" accept=".jpg,.jpeg,.png,.webp" onChange={event=>void setFile(event.target.files?.[0],'covers')}/></label>{coverUrl&&<button className="button" onClick={()=>setCrop(true)}><Scissors size={15}/> Zuschneiden</button>}</div></div>
          <div className="edit-audio"><FileAudio size={27}/><p>{current.audio?.name||beat.audio_name||'Audiodatei'}</p>{audioUrl&&<audio controls src={audioUrl} preload="metadata"/>}<small>{duration(beat.duration)}</small><label className="button file-control">{audioUrl?'Audio ersetzen':'Audio auswählen'}<input key={'audio'+current.version} type="file" accept=".mp3,.wav" onChange={event=>void setFile(event.target.files?.[0],'audio')}/></label></div></div>
          <div className="edit-fields">
            <label>Titel<input maxLength={120} value={beat.title} onChange={event=>update({title:event.target.value})}/></label>
            <label>BPM<input type="number" min="1" max="400" value={beat.bpm||''} onChange={event=>update({bpm:+event.target.value})}/></label>
            <label>Key<select value={beat.musical_key} onChange={event=>update({musical_key:event.target.value})}>{keys.map(key=><option key={key}>{key}</option>)}</select></label>
            <label>Hauptgenre<select value={beat.genre} onChange={event=>update({genre:event.target.value})}>{genreOptions.map(genre=><option key={genre}>{genre}</option>)}</select></label>
            <label>Subgenre<select value={beat.subgenre} onChange={event=>update({subgenre:event.target.value})}><option value="">Auswählen</option>{subOptions.map(genre=><option key={genre}>{genre}</option>)}</select></label>
            <label>Release-Datum<input type="date" value={beat.release_date} onChange={event=>update({release_date:event.target.value})}/></label>
            <label>Position<input type="number" value={beat.position} onChange={event=>update({position:+event.target.value})}/></label>
            <label className="full">Weitere Genres<select multiple size={4} value={beat.extra_genres} onChange={event=>update({extra_genres:Array.from(event.target.selectedOptions,option=>option.value)})}>{genreOptions.map(genre=><option key={genre}>{genre}</option>)}</select></label>
            <label className="full">Tags<textarea key={'tags'+current.version} defaultValue={beat.tags.join(', ')} placeholder="Mit Komma trennen" onChange={event=>update({tags:unique(event.target.value.split(',').map(value=>value.trim()))})}/></label>
            <label className="full">Beschreibung<textarea value={beat.description} onChange={event=>update({description:event.target.value})}/></label>
          </div>
          <div className="detail-actions">{beat.published?<><button className="button" onClick={()=>void save([current],false)}>Veröffentlichung zurückziehen</button><button className="button primary" onClick={()=>void save([current],true)}>Änderungen speichern</button></>:<><button className="button" onClick={()=>void save([current],false)}>Entwurf speichern</button><button className="button primary" onClick={()=>void save([current],true)}>Veröffentlichen</button></>}</div>
        </fieldset>
        {crop&&coverUrl&&<Crop url={coverUrl} onClose={()=>setCrop(false)} onApply={file=>{update({},{cover:file});setCrop(false)}}/>}
      </section>}
      <form className="glass panel taxonomy" onSubmit={createTaxonomy}><h2>Eigene Genres</h2><div className="detail-actions"><select aria-label="Typ" value={kind} onChange={event=>setKind(event.target.value as Taxonomy['kind'])}><option value="genre">Genre</option><option value="subgenre">Subgenre</option></select><input aria-label="Name" value={taxName} maxLength={80} onChange={event=>setTaxName(event.target.value)} placeholder="Name" required/><button className="button" disabled={busy}><Plus size={16}/> Hinzufügen</button></div></form>
      <section className="glass panel"><h2>Archiv verwalten</h2>{rows.length===0&&<p>Noch keine gespeicherten Beats.</p>}{rows.map((row,index)=><div className="admin-row" key={row.id}><div><b>{row.title}</b><small>{row.published?'Veröffentlicht':'Entwurf'} · {row.bpm} BPM · {row.musical_key}</small></div><div className="row-actions"><button className="icon-btn" disabled={busy||index===0} aria-label={row.title+' nach oben'} onClick={()=>void move(row,-1)}><ArrowUp size={17}/></button><button className="icon-btn" disabled={busy||index===rows.length-1} aria-label={row.title+' nach unten'} onClick={()=>void move(row,1)}><ArrowDown size={17}/></button><button className="button" disabled={busy} onClick={()=>edit(row)}>Bearbeiten</button><button className="icon-btn" disabled={busy} aria-label={row.title+' löschen'} onClick={()=>void remove(row)}><Trash2 size={17}/></button></div></div>)}</section>
    </>}
    {progress&&<div className="toast glass" role="status">{progress}</div>}
    {feedback&&<div className="toast glass" role="status">{feedback}<button className="icon-btn" aria-label="Meldung schließen" onClick={()=>setFeedback('')}><X size={17}/></button></div>}
  </main>
}
