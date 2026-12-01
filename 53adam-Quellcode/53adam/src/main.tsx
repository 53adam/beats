import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Search,Play,Pause,SkipBack,SkipForward,Volume2,ListMusic,X,Download,Disc3,AudioLines} from 'lucide-react'
import {demos,supabase,media,audioDownload,duration,message,type Beat} from './data'
import {Admin} from './admin'
import './style.css'

export function Cover({beat,className=''}:{beat:Beat;className?:string}){
  const [src,setSrc]=useState('')
  useEffect(()=>{
    let current=true
    setSrc('')
    if(beat.cover_path) void media(beat,'covers').then(url=>{if(current)setSrc(url)}).catch(()=>{})
    return ()=>{current=false}
  },[beat.id,beat.cover_path])
  return <div className={'cover '+className}>{src?<img src={src} alt="" draggable={false}/>:<Disc3 aria-hidden/>}</div>
}

const offline = location.protocol === 'file:'
const currentPath = () => offline ? (location.hash.slice(1) || '/') : location.pathname

function App(){
  const [beats,setBeats]=useState<Beat[]>(supabase?[]:demos)
  const [path,setPath]=useState(currentPath)
  const [loading,setLoading]=useState(Boolean(supabase))
  const [readError,setReadError]=useState('')
  const [notice,setNotice]=useState('')
  const [searchOpen,setSearchOpen]=useState(false)
  const [query,setQuery]=useState('')
  const [active,setActive]=useState<Beat|null>(null)
  const [queue,setQueue]=useState<Beat[]>([])
  const [queueOpen,setQueueOpen]=useState(false)
  const [playing,setPlaying]=useState(false)
  const [time,setTime]=useState(0)
  const [length,setLength]=useState(0)
  const [volume,setVolume]=useState(0.8)
  const [downloadBusy,setDownloadBusy]=useState(false)
  const audio=useRef<HTMLAudioElement>(null)
  const request=useRef(0)
  const search=useRef<HTMLInputElement>(null)
  const detailDialog=useRef<HTMLDialogElement>(null)
  const detailId=path.split('/')[1]==='beats'?path.split('/')[2]:undefined
  const detail=beats.find(beat=>beat.id===detailId)
  const admin=path==='/admin'
  function go(next:string){
    if(offline)location.hash=next
    else history.pushState(null,'',next)
    setPath(next)
  }
  useEffect(()=>{const event=offline?'hashchange':'popstate';const sync=()=>setPath(currentPath());addEventListener(event,sync);return()=>removeEventListener(event,sync)},[])
  useEffect(()=>{if(searchOpen)search.current?.focus()},[searchOpen])
  useEffect(()=>{
    const dialog=detailDialog.current
    if(detail && dialog && !dialog.open)dialog.showModal()
  },[detail])
  async function refresh(){
    if(!supabase)return
    setReadError('')
    const rows:Beat[]=[]
    for(let start=0;;start+=500){
      const {data,error}=await supabase.from('beats').select('*').eq('published',true).order('position').order('id').range(start,start+499)
      if(error){setReadError(message(error));break}
      rows.push(...data)
      if(data.length<500){setBeats(rows);break}
    }
    setLoading(false)
  }
  useEffect(()=>{void refresh()},[])
  const searchTerm=query.trim().toLocaleLowerCase('de')
  const visible=beats.filter(beat=>beat.title.toLocaleLowerCase('de').includes(searchTerm))
  async function play(beat:Beat,list?:Beat[],toggle=true){
    const player=audio.current
    if(!player)return
    if(active?.id===beat.id&&player.getAttribute('src')){
      if(toggle&&!player.paused){player.pause();return}
      try{await player.play()}catch(error){setNotice(message(error))}
      return
    }
    const token=++request.current
    player.pause()
    player.removeAttribute('src')
    player.load()
    setActive(beat)
    if(list)setQueue(list)
    setTime(0)
    setLength(beat.duration)
    setNotice('')
    try{
      const url=await media(beat,'audio')
      if(token!==request.current)return
      player.src=url
      player.volume=volume
      await player.play()
    }catch(error){if(token===request.current)setNotice('Wiedergabe fehlgeschlagen. '+message(error))}
  }
  function skip(direction:number,wrap=true){
    const index=queue.findIndex(beat=>beat.id===active?.id)
    const next=index+direction
    if(queue.length&&(wrap||(next>=0&&next<queue.length)))void play(queue[(next+queue.length)%queue.length],undefined,false)
  }
  async function download(beat:Beat){
    setDownloadBusy(true)
    setNotice('')
    try{audioDownload(await media(beat,'audio',true),beat.audio_name||beat.title)}
    catch(error){setNotice('Download fehlgeschlagen. '+message(error))}
    finally{setDownloadBusy(false)}
  }
  return <>
    <header className="header"><div className="header-content">
      <a href="/" className="brand" onClick={event=>{event.preventDefault();go('/')}}>53adam<span>.</span></a>
      <a href="/" className="nav-link" onClick={event=>{event.preventDefault();go('/')}}>BEATS</a>
      <button className="icon-btn search-toggle" aria-label="Suche öffnen" aria-expanded={searchOpen} onClick={()=>{if(admin){go('/');setSearchOpen(true)}else{if(searchOpen)setQuery('');setSearchOpen(!searchOpen)}}}><Search size={20}/></button>
    </div></header>
    <audio ref={audio} preload="metadata" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onTimeUpdate={event=>setTime(event.currentTarget.currentTime)} onLoadedMetadata={event=>setLength(event.currentTarget.duration)} onEnded={()=>{setPlaying(false);skip(1,false)}}/>
    {admin?<Admin onChange={refresh}/>:<main className="archive">
      <div className="archive-heading"><div><p className="eyebrow"><span className="status-dot"/> 53ADAM / ARCHIVE</p><h1>BEATS</h1></div><div className="archive-count"><AudioLines size={17}/><span>{String(visible.length).padStart(2,'0')} {visible.length===1?'BEAT':'BEATS'}</span></div></div>
      {searchOpen&&<div className="search-field glass"><Search size={17}/><input ref={search} value={query} onChange={event=>setQuery(event.target.value)} placeholder="Beat-Titel suchen" aria-label="Beat-Titel suchen"/><button className="icon-btn" aria-label="Suche schließen" onClick={()=>{setQuery('');setSearchOpen(false)}}><X size={17}/></button></div>}
      {!supabase&&<p className="demo-label">DEMO-ARCHIV</p>}
      {loading&&<p className="empty">Archiv wird geladen …</p>}
      {readError&&<div className="empty" role="alert">{readError} <button className="button" onClick={()=>void refresh()}>Erneut laden</button></div>}
      {!loading&&!readError&&visible.length===0&&<div className="empty">{beats.length?'Keine passenden Beats.':'Noch keine veröffentlichten Beats.'}{beats.length>0&&<button className="button" onClick={()=>{setQuery('');search.current?.focus()}}>Suche zurücksetzen</button>}</div>}
      <div className="beat-grid">{visible.map((beat,index)=><article className="beat-card" key={beat.id}>
        <div className="cover-wrap">
          <a href={'/beats/'+beat.id} className="cover-link" aria-label={beat.title+' öffnen'} onClick={event=>{event.preventDefault();go('/beats/'+beat.id)}}><Cover beat={beat}/></a>
          <button className={'cover-play glass '+(active?.id===beat.id?'is-active':'')} aria-label={active?.id===beat.id&&playing?'Pause':'Abspielen'} onClick={()=>void play(beat,visible)}>{active?.id===beat.id&&playing?<Pause size={19} fill="currentColor"/>:<Play size={19} fill="currentColor"/>}</button>
        </div>
        <div className="beat-meta"><div><a className="beat-title" href={'/beats/'+beat.id} onClick={event=>{event.preventDefault();go('/beats/'+beat.id)}}>{beat.title}</a><p>{beat.bpm} BPM <i/> {beat.musical_key}</p></div><span className="genre" title={beat.genre}>{beat.genre}</span></div>
        <span className="sr-only">Beat {index+1}</span>
      </article>)}</div>
      {detailId&&!detail&&!loading&&!readError&&<p className="empty">Dieser Beat ist nicht verfügbar. <button className="button" onClick={()=>go('/')}>Zum Archiv</button></p>}
    </main>}
    {detail&&<dialog className="detail glass" ref={detailDialog} aria-labelledby="detail-title" onCancel={event=>{event.preventDefault();go('/')}} onClick={event=>{if(event.target===event.currentTarget)go('/')}}>
      <div className="detail-inner"><button className="icon-btn detail-close" aria-label="Detailansicht schließen" onClick={()=>go('/')}><X size={22}/></button>
        <Cover beat={detail}/><div className="detail-content"><p className="eyebrow">53ADAM</p><h2 id="detail-title">{detail.title}</h2><dl>
        {Object.entries({BPM:detail.bpm,Key:detail.musical_key,Genre:detail.genre,Subgenre:detail.subgenre||'—',Dauer:duration(detail.duration)}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {detail.description&&<p className="description">{detail.description}</p>}
        <div className="detail-actions"><button className="button primary" onClick={()=>void play(detail,visible.some(beat=>beat.id===detail.id)?visible:beats)}>{active?.id===detail.id&&playing?<Pause size={16}/>:<Play size={16}/>} {active?.id===detail.id&&playing?'Pause':'Abspielen'}</button><button className="button" disabled={downloadBusy} onClick={()=>void download(detail)}><Download size={16}/> Download</button></div>
        {active?.id===detail.id&&<input className="detail-seek" aria-label="Wiedergabeposition im Detail" type="range" min="0" max={length||1} step=".01" value={time} onChange={event=>{if(audio.current?.readyState)audio.current.currentTime=+event.target.value}}/>}
        {notice&&<p role="status">{notice}</p>}</div></div>
    </dialog>}
    {active&&<section aria-label="Globaler Player" className="player glass">
      {queueOpen&&<div className="queue glass"><header><b>Warteschlange</b><button className="icon-btn" aria-label="Warteschlange schließen" onClick={()=>setQueueOpen(false)}><X size={15}/></button></header>{queue.map(beat=><button className={beat.id===active.id?'queue-active':''} key={beat.id} onClick={()=>void play(beat)}><span>{beat.title}</span><small>{duration(beat.duration)}</small></button>)}</div>}
      <div className="player-track"><Cover beat={active}/><div><b>{active.title}</b><small>53adam</small></div></div>
      <div className="player-middle"><div className="transport"><button className="icon-btn" aria-label="Vorheriger Beat" onClick={()=>skip(-1)}><SkipBack size={17} fill="currentColor"/></button><button className="player-play" aria-label={playing?'Pause':'Abspielen'} onClick={()=>void play(active)}>{playing?<Pause size={17} fill="currentColor"/>:<Play size={17} fill="currentColor"/>}</button><button className="icon-btn" aria-label="Nächster Beat" onClick={()=>skip(1)}><SkipForward size={17} fill="currentColor"/></button></div><div className="seek"><span>{duration(time)}</span><input aria-label="Wiedergabeposition" type="range" min="0" max={length||1} step=".01" value={time} onChange={event=>{if(audio.current?.readyState)audio.current.currentTime=+event.target.value}}/><span>{duration(length)}</span></div></div>
      <div className="player-side"><Volume2 size={17}/><input aria-label="Lautstärke" type="range" min="0" max="1" step=".01" value={volume} onChange={event=>{const value=+event.target.value;setVolume(value);if(audio.current)audio.current.volume=value}}/><button className="icon-btn" aria-label="Warteschlange" aria-expanded={queueOpen} onClick={()=>setQueueOpen(!queueOpen)}><ListMusic size={19}/></button></div>
    </section>}
    {notice&&!detail&&<div className="toast glass" role="status">{notice}<button className="icon-btn" aria-label="Meldung schließen" onClick={()=>setNotice('')}><X size={17}/></button></div>}
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
